"""数据导入 —— Excel/CSV 批量导入检测数据。

导入模板按环节生成（见 ``records.build_import_template``），
列结构 = 公共列 + 环节特有列 + 字典药物列。

字典驱动的意义
--------------
模板里的药物列是**按字典表实时生成**的：管理员在字典里新增一个参数，
重新下载模板就多出一列，导入时这一列立刻参与判定 —— 业务代码零改动。

容错
----
- 表头按「名称 / 别名 / 编码」三种方式识别药物列；
- 未检出：填「未检出」「ND」「-」或留空 → 记为未检出；
- 数值列非法不中断整批，计入错误清单最后统一返回。
"""
from __future__ import annotations

import csv
import io
import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from app.core.logger import get_logger
from app.services import constants as C
from app.services.db import dumps, loads
from app.services.drugs import enabled_drugs, judge_results, resolve_by_alias
from app.services.records import _extra_column_map, _resolve_subject, ensure_extra_columns

logger = get_logger(__name__)

# 「未检出」的等价写法
ND_TOKENS = {"", "未检出", "nd", "ND", "Nd", "n/d", "N/A", "na", "-", "—", "－", "无", "not detected", "未测"}

# 模板示例行的特征 —— 导入时直接跳过，避免示例被当成真实数据。
# 只认「单位名带『示例』」这一组合，避免误伤真实的大黄鱼、南美白对虾等样品。
_TEMPLATE_SAMPLE_MARKER = "示例"


class ImportError_(Exception):
    """导入失败。"""


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _to_float(value: Any) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().replace("μg/kg", "").replace("ug/kg", "").replace(",", "")
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def _read_table(filename: str, content: bytes) -> List[List[str]]:
    """读 Excel / CSV 为二维表。"""
    lower = filename.lower()
    if lower.endswith((".xlsx", ".xlsm")):
        try:
            from openpyxl import load_workbook
        except ImportError as exc:  # pragma: no cover
            raise ImportError_("缺少 openpyxl，无法读取 Excel 文件") from exc
        wb = load_workbook(io.BytesIO(content), data_only=True, read_only=True)
        ws = wb[wb.sheetnames[0]]
        rows: List[List[str]] = []
        for row in ws.iter_rows(values_only=True):
            rows.append(["" if c is None else str(c).strip() for c in row])
        wb.close()
        return rows
    if lower.endswith(".xls"):
        raise ImportError_("暂不支持 .xls 老格式，请另存为 .xlsx 后导入")
    # CSV —— 尝试 utf-8-sig，失败回退 gbk（Excel 导出的中文 CSV 常见）
    for encoding in ("utf-8-sig", "gbk", "utf-8"):
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:  # pragma: no cover
        raise ImportError_("无法识别文件编码，请另存为 .xlsx 后导入")
    reader = csv.reader(io.StringIO(text))
    return [[(c or "").strip() for c in row] for row in reader]


def preview_import(
    filename: str, content: bytes, stage: str
) -> Dict[str, Any]:
    """导入预检：解析文件、识别列、给出将要写入的条数与错误清单。"""
    if not C.is_valid_stage(stage):
        raise ImportError_(f"无效的环节：{stage}")
    rows = _read_table(filename, content)
    if len(rows) < 2:
        raise ImportError_("文件里没有数据行（至少需要表头 + 1 行数据）")

    header = rows[0]
    data_rows = [r for r in rows[1:] if any(str(c).strip() for c in r)]

    with _read_conn() as c:
        drugs = enabled_drugs(c)

    # 列映射：公共列 / 环节列 / 药物列
    base_map = {
        "检测编号": "record_no",
        "样品编号": "sample_no",
        "样品名称": "sample_name",
        "抽样日期": "sample_date",
        "被抽样单位名称": "subject_name",
        "品种": "species",
        "产地": "origin",
        "批次号": "batch_no",
        "数量": "quantity",
        "数量单位": "quantity_unit",
        "报告编号": "report_no",
        "检测机构": "detector",
        "备注": "remark",
    }
    extra_map = _extra_column_map(stage)
    mapping: Dict[int, str] = {}
    drug_cols: Dict[int, str] = {}
    unknown: List[str] = []

    for idx, label in enumerate(header):
        if not label:
            continue
        if label in base_map:
            mapping[idx] = base_map[label]
        elif label in extra_map:
            mapping[idx] = f"extra::{label}"
        else:
            code = resolve_by_alias(label, drugs)
            if code:
                drug_cols[idx] = code
            else:
                unknown.append(label)

    return {
        "stage": stage,
        "filename": filename,
        "header": header,
        "row_count": len(data_rows),
        "mapped_columns": [
            {"index": i, "header": header[i], "field": f}
            for i, f in sorted(mapping.items())
        ],
        "drug_columns": [
            {
                "index": i,
                "header": header[i],
                "code": code,
                "name": next((d["name"] for d in drugs if d["code"] == code), code),
            }
            for i, code in sorted(drug_cols.items())
        ],
        "unknown_columns": unknown,
    }


def _read_conn():
    from app.services.db import conn

    return conn()


def import_records(
    c: sqlite3.Connection,
    filename: str,
    content: bytes,
    stage: str,
    operator: str = "",
    dry_run: bool = False,
) -> Dict[str, Any]:
    """导入检测数据。``dry_run=True`` 时只做校验不落库。"""
    if not C.is_valid_stage(stage):
        raise ImportError_(f"无效的环节：{stage}")
    rows = _read_table(filename, content)
    if len(rows) < 2:
        raise ImportError_("文件里没有数据行（至少需要表头 + 1 行数据）")

    header = rows[0]
    data_rows = [r for r in rows[1:] if any(str(c).strip() for c in r)]

    ensure_extra_columns(c, stage)
    drugs = enabled_drugs(c)
    drug_map_by_code = {d["code"]: d for d in drugs}
    extra_map = _extra_column_map(stage)

    base_map = {
        "检测编号": "record_no",
        "样品编号": "sample_no",
        "样品名称": "sample_name",
        "抽样日期": "sample_date",
        "被抽样单位名称": "subject_name",
        "品种": "species",
        "产地": "origin",
        "批次号": "batch_no",
        "数量": "quantity",
        "数量单位": "quantity_unit",
        "报告编号": "report_no",
        "检测机构": "detector",
        "备注": "remark",
    }

    mapping: Dict[int, str] = {}
    drug_cols: Dict[int, str] = {}
    for idx, label in enumerate(header):
        if not label:
            continue
        if label in base_map:
            mapping[idx] = base_map[label]
        elif label in extra_map:
            mapping[idx] = f"extra::{label}"
        else:
            code = resolve_by_alias(label, drugs)
            if code:
                drug_cols[idx] = code

    errors: List[Dict[str, Any]] = []
    inserted = 0
    skipped = 0
    created_ids: List[int] = []
    now = _now()
    today = datetime.now().strftime("%Y%m%d")
    prefix = {
        C.STAGE_SEEDLING: "MZ",
        C.STAGE_AQUACULTURE: "YZ",
        C.STAGE_PROCESSING: "JG",
        C.STAGE_STORAGE: "ZY",
        C.STAGE_MARKET: "SC",
    }.get(stage, "CY")
    # 序号取「当天该环节已有的最大序号」，不能用 COUNT ——
    # 中间删过记录时 COUNT 会回退，导致自动生成的编号撞号。
    _row = c.execute(
        "SELECT record_no FROM detection_records WHERE record_no LIKE ? "
        "ORDER BY record_no DESC LIMIT 1",
        (f"{prefix}{today}%",),
    ).fetchone()
    seq = 0
    if _row:
        try:
            seq = int(str(_row[0])[len(prefix) + len(today):])
        except ValueError:
            seq = 0

    for line_no, row in enumerate(data_rows, start=2):
        record: Dict[str, Any] = {"stage": stage}
        extras: Dict[str, Any] = {}
        results: Dict[str, Any] = {}

        for idx, raw in enumerate(row):
            field = mapping.get(idx)
            if field:
                if field.startswith("extra::"):
                    extras[field[7:]] = str(raw or "").strip()
                else:
                    record[field] = str(raw or "").strip()
                continue
            code = drug_cols.get(idx)
            if code:
                text = str(raw or "").strip()
                if text in ND_TOKENS:
                    results[code] = {"value": None, "nd": True}
                else:
                    value = _to_float(text)
                    if value is None:
                        errors.append(
                            {
                                "row": line_no,
                                "field": header[idx],
                                "message": f"「{text}」不是有效数值，已按未检出处理",
                                "level": "warn",
                            }
                        )
                        results[code] = {"value": None, "nd": True}
                    else:
                        results[code] = {"value": value, "nd": False}

        if not record.get("sample_name"):
            errors.append(
                {"row": line_no, "field": "样品名称", "message": "样品名称为空，已跳过该行", "level": "error"}
            )
            skipped += 1
            continue

        # 模板示例行若被原样留在数据页里，会被当成真实数据入库 —— 直接拦掉。
        if (
            _TEMPLATE_SAMPLE_MARKER in record.get("subject_name", "")
            or _TEMPLATE_SAMPLE_MARKER in record.get("detector", "")
            or _TEMPLATE_SAMPLE_MARKER in record.get("sample_name", "")
        ):
            errors.append(
                {
                    "row": line_no,
                    "field": "样品名称",
                    "message": "这一行是模板示例数据，已跳过（如需导入请改写示例字段）",
                    "level": "warn",
                }
            )
            skipped += 1
            continue

        record["drug_results"] = results
        record["extras"] = extras
        if not record.get("record_no"):
            # 逐个探测下一个未被占用的序号，避免撞号
            while True:
                seq += 1
                candidate = f"{prefix}{today}{seq:03d}"
                taken = c.execute(
                    "SELECT 1 FROM detection_records WHERE record_no = ?",
                    (candidate,),
                ).fetchone()
                if not taken:
                    record["record_no"] = candidate
                    break

        dup = c.execute(
            "SELECT 1 FROM detection_records WHERE record_no = ?",
            (record["record_no"],),
        ).fetchone()
        if dup:
            errors.append(
                {
                    "row": line_no,
                    "field": "检测编号",
                    "message": f"检测编号「{record['record_no']}」已存在，已跳过",
                    "level": "error",
                }
            )
            skipped += 1
            continue

        if dry_run:
            inserted += 1
            continue

        subject_name = str(record.get("subject_name") or "").strip()
        subject_id = _resolve_subject(c, subject_name) if subject_name else None

        quantity = record.pop("quantity", None)
        qty = _to_float(quantity)

        verdict = judge_results(results, drug_map_by_code)

        cols = {
            "record_no": record["record_no"],
            "stage": stage,
            "sample_no": record.get("sample_no", ""),
            "sample_name": record.get("sample_name", ""),
            "sample_date": record.get("sample_date", ""),
            "subject_id": subject_id,
            "species": record.get("species", ""),
            "origin": record.get("origin", ""),
            "batch_no": record.get("batch_no", ""),
            "quantity": qty,
            "quantity_unit": record.get("quantity_unit", ""),
            "drug_results": dumps(results),
            "judgement": verdict["judgement"],
            "risk_level": verdict["risk_level"],
            "exceed_items": dumps(verdict["exceed_items"]),
            "report_no": record.get("report_no", ""),
            "detector": record.get("detector", ""),
            "remark": record.get("remark", ""),
            "created_by": operator,
            "created_at": now,
            "updated_at": now,
        }
        for label, col in extra_map.items():
            cols[col] = str(extras.get(label, "") or "")

        names = list(cols.keys())
        cur = c.execute(
            f"INSERT INTO detection_records ({', '.join(names)})"
            f" VALUES ({', '.join('?' for _ in names)})",
            [cols[n] for n in names],
        )
        created_ids.append(int(cur.lastrowid))
        inserted += 1

    return {
        "inserted": inserted,
        "skipped": skipped,
        "errors": errors,
        "total_rows": len(data_rows),
        "drug_columns": len(drug_cols),
        "_ids": created_ids,
    }


# ---------------------------------------------------------------- 模板生成


def build_template_xlsx(stage: str) -> Tuple[bytes, str]:
    """生成某环节的导入模板 (.xlsx)。返回 (内容, 文件名)。"""
    from app.services.records import build_import_template

    template = build_import_template(stage)
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
    except ImportError as exc:  # pragma: no cover
        raise ImportError_("缺少 openpyxl，无法生成 Excel 模板") from exc

    wb = Workbook()
    ws = wb.active
    ws.title = f"{template['stage_label']}导入模板"

    headers = [c["label"] for c in template["columns"]]
    ws.append(headers)

    header_fill = PatternFill("solid", fgColor="0F2C33")
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF", size=11)
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for col in template["columns"]:
        if col["type"] == "drug":
            note = col.get("note") or ""
            if note:
                ws.cell(row=1, column=headers.index(col["label"]) + 1).comment = None

    # 列宽
    for i, h in enumerate(headers, start=1):
        ws.column_dimensions[ws.cell(row=1, column=i).column_letter].width = max(
            14, min(28, len(str(h)) * 2.2 + 6)
        )
    ws.freeze_panes = "A2"

    # 说明页
    guide = wb.create_sheet("填写说明")
    guide.append(["字段", "说明"])
    for cell in guide[1]:
        cell.font = Font(bold=True)
    for c in template["columns"]:
        note = c.get("note") or ("必填" if c.get("required") else "选填")
        guide.append([c["label"], note])
    guide.append([])
    guide.append(["统计口径", template["caliber"]["summary"]])
    guide.append(["分母定义", template["caliber"]["denominator"]])
    guide.append([])
    for line in template["instructions"]:
        guide.append([line])

    # 示例行放在「填写说明」页，**不放数据页** ——
    # 否则用户填完表直接导入，示例行会被当成真实数据入库。
    example = wb.create_sheet("填写示例")
    example.append(["这是示例，不是真实数据，请勿在「数据表」中保留示例行"])
    example.cell(row=1, column=1).font = Font(bold=True, color="C0392B")
    example.append([])
    example.append(headers)
    for cell in example[3]:
        cell.font = Font(bold=True)
        cell.fill = PatternFill("solid", fgColor="E8F6F7")
    example.append([template["sample_row"].get(h, "") for h in headers])
    for i, h in enumerate(headers, start=1):
        example.column_dimensions[example.cell(row=3, column=i).column_letter].width = max(
            14, min(28, len(str(h)) * 2.2 + 6)
        )
    example.freeze_panes = "A4"

    guide.column_dimensions["A"].width = 22
    guide.column_dimensions["B"].width = 78

    buf = io.BytesIO()
    wb.save(buf)
    filename = f"{template['stage_label']}检测数据导入模板.xlsx"
    return buf.getvalue(), filename


def export_records_xlsx(
    c: sqlite3.Connection, stage: str, record_ids: Optional[List[int]] = None
) -> Tuple[bytes, str]:
    """导出某环节的检测数据为 .xlsx（列结构与模板对齐）。"""
    from app.services.records import build_import_template

    template = build_import_template(stage)
    drugs = enabled_drugs(c)
    drug_map_by_code = {d["code"]: d for d in drugs}

    if record_ids:
        marks = ", ".join("?" for _ in record_ids)
        rows = fetch_rows(c, f"SELECT * FROM detection_records WHERE id IN ({marks})", record_ids)
    else:
        rows = fetch_rows(
            c, "SELECT * FROM detection_records WHERE stage = ? ORDER BY sample_date DESC", [stage]
        )

    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
    except ImportError as exc:  # pragma: no cover
        raise ImportError_("缺少 openpyxl，无法导出 Excel") from exc

    wb = Workbook()
    ws = wb.active
    ws.title = "检测数据"
    headers = [c["label"] for c in template["columns"]]
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF", size=11)
        cell.fill = PatternFill("solid", fgColor="0F2C33")
        cell.alignment = Alignment(horizontal="center", vertical="center")

    extra_map = _extra_column_map(stage)
    base_keys = {
        "检测编号": "record_no",
        "样品编号": "sample_no",
        "样品名称": "sample_name",
        "抽样日期": "sample_date",
        "被抽样单位名称": "subject_name",
        "品种": "species",
        "产地": "origin",
        "批次号": "batch_no",
        "数量": "quantity",
        "数量单位": "quantity_unit",
        "报告编号": "report_no",
        "检测机构": "detector",
        "备注": "remark",
    }

    for r in rows:
        subject = c.execute(
            "SELECT name FROM subjects WHERE id = ?", (r.get("subject_id"),)
        ).fetchone()
        subject_name = subject["name"] if subject else ""
        results = loads(r.get("drug_results"), {}) or {}
        line: List[Any] = []
        for col in template["columns"]:
            label = col["label"]
            if label in base_keys:
                line.append(r.get(base_keys[label]) or "")
            elif label in extra_map:
                line.append(r.get(extra_map[label]) or "")
            elif col.get("type") == "drug":
                entry = results.get(col["key"])
                if not entry:
                    line.append("")
                elif entry.get("nd"):
                    line.append("未检出")
                else:
                    line.append(entry.get("value"))
            else:
                line.append("")
        ws.append(line)

    for i, h in enumerate(headers, start=1):
        ws.column_dimensions[ws.cell(row=1, column=i).column_letter].width = max(
            14, min(26, len(str(h)) * 2.2 + 6)
        )
    ws.freeze_panes = "A2"

    buf = io.BytesIO()
    wb.save(buf)
    filename = f"{template['stage_label']}检测数据导出.xlsx"
    return buf.getvalue(), filename


def fetch_rows(c: sqlite3.Connection, sql: str, params: Any) -> List[Dict[str, Any]]:
    from app.services.db import fetch_all

    return fetch_all(c, sql, params)

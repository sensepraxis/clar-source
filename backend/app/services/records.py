"""检测数据宽表 —— 五环节共用的数据表 + 各环节独立列表。

宽表设计
--------
``detection_records`` 存的是**业务字段**，药物结果存在 ``drug_results`` JSON 里。
这样字典表增删药物时，历史数据不用改表结构，宽表列也能跟着动态伸缩。

各环节独立
----------
- 列表：``list_records(stage=...)`` 按环节过滤；每个环节的列表列由
  ``constants.STAGE_MAP[stage]["list_fields"]`` 声明，接口一并返回；
- 导入模板：``build_import_template(stage)`` 按环节生成不同表头；
- 统计口径：``stage_stats(stage)`` 按环节声明的 ``stat_caliber`` 计算指标。
"""
from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.core.logger import get_logger
from app.services import constants as C
from app.services.db import dumps, fetch_all, fetch_one, loads, tx
from app.services.drugs import judge_results, drug_map, enabled_drugs

logger = get_logger(__name__)


class RecordError(Exception):
    """检测数据操作失败。"""


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


# 环节特有字段在检测记录表里的实际列名映射
STAGE_EXTRA_COLUMNS: Dict[str, Dict[str, str]] = {
    C.STAGE_SEEDLING: {
        "苗种来源": "seedling_source",
        "规格(万尾/kg)": "specification",
        "育苗批次": "fry_batch",
    },
    C.STAGE_AQUACULTURE: {
        "养殖面积(亩)": "farm_area",
        "养殖模式": "culture_mode",
        "饲料品牌": "feed_brand",
        "养殖开始日期": "culture_start_date",
    },
    C.STAGE_PROCESSING: {
        "加工方式": "process_mode",
        "加工日期": "process_date",
    },
    C.STAGE_STORAGE: {
        "贮运方式": "storage_mode",
        "起运日期": "depart_date",
        "到达日期": "arrive_date",
        "运输时长(h)": "duration_hours",
        "运输温度(℃)": "temp_c",
    },
    C.STAGE_MARKET: {
        "销售形态": "sale_form",
        "销售渠道": "channel",
        "交易市场": "market_name",
        "零售摊位": "stall",
    },
}


def _extra_column_map(stage: str) -> Dict[str, str]:
    return STAGE_EXTRA_COLUMNS.get(stage, {})


def ensure_extra_columns(c: sqlite3.Connection, stage: str) -> None:
    """确保环节特有列在物理表中存在（字典化导入模板的兜底）。"""
    for col in _extra_column_map(stage).values():
        try:
            c.execute(f"ALTER TABLE detection_records ADD COLUMN {col} TEXT DEFAULT ''")
            c.commit()
        except sqlite3.OperationalError:
            pass  # 已存在


# ---------------------------------------------------------------- 序列化


def _parse_results(raw: Any) -> Dict[str, Any]:
    data = loads(raw, {}) or {}
    return data if isinstance(data, dict) else {}


def _public(row: Dict[str, Any], drugs: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    """把一行记录转成前端视图（补上药品结论摘要）。"""
    results = _parse_results(row.get("drug_results"))
    items: List[Dict[str, Any]] = []
    for code, entry in results.items():
        meta = drugs.get(code)
        name = meta.get("name") if meta else code
        unit = meta.get("unit", "") if meta else ""
        value = entry.get("value")
        nd = bool(entry.get("nd"))
        limit = meta.get("limit_value") if meta else None
        items.append(
            {
                "code": code,
                "name": name,
                "value": value,
                "nd": nd,
                "unit": unit,
                "limit": limit,
                "forbidden": bool(meta.get("is_forbidden")) if meta else False,
                "exceed": bool(
                    (meta and meta.get("is_forbidden") and value not in (None, "") and float(value or 0) > 0)
                    or (limit not in (None, "") and value not in (None, "") and float(value or 0) > float(limit))
                ),
            }
        )
    return {
        "id": row.get("id"),
        "record_no": row.get("record_no", ""),
        "stage": row.get("stage", ""),
        "sample_no": row.get("sample_no", ""),
        "sample_name": row.get("sample_name", ""),
        "sample_date": row.get("sample_date", ""),
        "subject_id": row.get("subject_id"),
        "subject_name": row.get("subject_name", "") or "",
        "species": row.get("species", ""),
        "origin": row.get("origin", ""),
        "batch_no": row.get("batch_no", ""),
        "quantity": row.get("quantity"),
        "quantity_unit": row.get("quantity_unit", ""),
        "drug_results": results,
        "drug_items": items,
        "judgement": row.get("judgement", "未判定"),
        "risk_level": row.get("risk_level", "normal"),
        "exceed_items": loads(row.get("exceed_items"), []) or [],
        "report_no": row.get("report_no", ""),
        "detector": row.get("detector", ""),
        "remark": row.get("remark", ""),
        "created_by": row.get("created_by", ""),
        "created_at": row.get("created_at", ""),
        "updated_at": row.get("updated_at", ""),
        "extras": {
            key: row.get(col, "")
            for key, col in _extra_column_map(row.get("stage", "")).items()
        },
    }


# ---------------------------------------------------------------- 查询


def list_records(
    c: sqlite3.Connection,
    stage: str,
    keyword: str = "",
    judgement: str = "",
    risk_level: str = "",
    subject_id: Optional[int] = None,
    species: str = "",
    date_from: str = "",
    date_to: str = "",
    drug_code: str = "",
    page: int = 1,
    page_size: int = 20,
) -> Dict[str, Any]:
    """某环节的检测数据列表（分页）。"""
    drugs = drug_map(c)
    where: List[str] = ["r.stage = ?"]
    params: List[Any] = [stage]

    if keyword:
        where.append(
            "(r.record_no LIKE ? OR r.sample_no LIKE ? OR r.sample_name LIKE ?"
            " OR r.batch_no LIKE ? OR r.species LIKE ? OR s.name LIKE ?)"
        )
        like = f"%{keyword}%"
        params.extend([like] * 6)
    if judgement:
        where.append("r.judgement = ?")
        params.append(judgement)
    if risk_level:
        where.append("r.risk_level = ?")
        params.append(risk_level)
    if subject_id:
        where.append("r.subject_id = ?")
        params.append(int(subject_id))
    if species:
        where.append("r.species = ?")
        params.append(species)
    if date_from:
        where.append("r.sample_date >= ?")
        params.append(date_from)
    if date_to:
        where.append("r.sample_date <= ?")
        params.append(date_to)

    where_sql = " AND ".join(where)
    # 关键词会命中主体名（s.name），所以计数查询也必须 JOIN subjects，
    # 否则会出现「查得到列表、查不到总数」甚至直接报列不存在的错。
    from_sql = (
        "FROM detection_records r LEFT JOIN subjects s ON s.id = r.subject_id"
    )
    total = (
        c.execute(
            f"SELECT COUNT(*) {from_sql} WHERE {where_sql}", params
        ).fetchone()[0]
    )

    offset = max(0, (page - 1) * page_size)
    rows = fetch_all(
        c,
        f"""
        SELECT r.*, s.name AS subject_name
        FROM detection_records r
        LEFT JOIN subjects s ON s.id = r.subject_id
        WHERE {where_sql}
        ORDER BY r.sample_date DESC, r.id DESC
        LIMIT ? OFFSET ?
        """,
        [*params, page_size, offset],
    )

    items: List[Dict[str, Any]] = []
    for row in rows:
        item = _public(row, drugs)
        if drug_code:
            entry = item["drug_results"].get(drug_code)
            if not entry:
                continue
            items.append(item)
        else:
            items.append(item)

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "stage": stage,
        "stage_meta": C.STAGE_MAP.get(stage, {}),
    }


def get_record(c: sqlite3.Connection, record_id: int) -> Optional[Dict[str, Any]]:
    drugs = drug_map(c)
    row = fetch_one(
        c,
        """
        SELECT r.*, s.name AS subject_name
        FROM detection_records r
        LEFT JOIN subjects s ON s.id = r.subject_id
        WHERE r.id = ?
        """,
        (record_id,),
    )
    return _public(row, drugs) if row else None


# ---------------------------------------------------------------- 写入


def _resolve_subject(
    c: sqlite3.Connection, name: str, subject_type: str = ""
) -> Optional[int]:
    """按名称找主体；找不到就建一个。"""
    name = (name or "").strip()
    if not name:
        return None
    row = fetch_one(c, "SELECT id FROM subjects WHERE name = ?", (name,))
    if row:
        return int(row["id"])
    now = _now()
    cur = c.execute(
        """
        INSERT INTO subjects (name, subject_type, created_at, updated_at)
        VALUES (?,?,?,?)
        """,
        (name, subject_type or "养殖户", now, now),
    )
    return int(cur.lastrowid)


def _build_results(
    c: sqlite3.Connection, payload: Dict[str, Any]
) -> Dict[str, Any]:
    """把请求里的药物结果整理成 ``{code: {value, nd}}``。"""
    raw = payload.get("drug_results") or {}
    if not isinstance(raw, dict):
        return {}
    valid = {d["code"] for d in enabled_drugs(c)}
    out: Dict[str, Any] = {}
    for code, entry in raw.items():
        if code not in valid:
            continue
        if isinstance(entry, dict):
            value = entry.get("value")
            nd = bool(entry.get("nd"))
        else:
            value = entry
            nd = False
        if nd:
            out[code] = {"value": None, "nd": True}
            continue
        if value in (None, ""):
            continue
        try:
            out[code] = {"value": float(value), "nd": False}
        except (TypeError, ValueError):
            continue
    return out


def create_record(
    c: sqlite3.Connection, payload: Dict[str, Any], operator: str = ""
) -> Dict[str, Any]:
    """新增一条检测数据。"""
    stage = str(payload.get("stage") or "").strip()
    if not C.is_valid_stage(stage):
        raise RecordError(f"无效的环节：{stage}")

    ensure_extra_columns(c, stage)
    extra_map = _extra_column_map(stage)

    record_no = str(payload.get("record_no") or "").strip()
    if not record_no:
        record_no = _auto_record_no(c, stage)
    if c.execute(
        "SELECT 1 FROM detection_records WHERE record_no = ?", (record_no,)
    ).fetchone():
        raise RecordError(f"检测编号「{record_no}」已存在")

    subject_name = str(payload.get("subject_name") or "").strip()
    subject_id = payload.get("subject_id")
    if subject_id in (None, ""):
        subject_id = _resolve_subject(
            c, subject_name, str(payload.get("subject_type") or "")
        )
    else:
        subject_id = int(subject_id)

    results = _build_results(c, payload)
    drugs = drug_map(c)
    verdict = judge_results(results, drugs)

    quantity = payload.get("quantity")
    try:
        quantity = float(quantity) if quantity not in (None, "") else None
    except (TypeError, ValueError):
        quantity = None

    now = _now()
    cols = {
        "record_no": record_no,
        "stage": stage,
        "sample_no": str(payload.get("sample_no") or "").strip(),
        "sample_name": str(payload.get("sample_name") or "").strip(),
        "sample_date": str(payload.get("sample_date") or "").strip(),
        "subject_id": subject_id,
        "species": str(payload.get("species") or "").strip(),
        "origin": str(payload.get("origin") or "").strip(),
        "batch_no": str(payload.get("batch_no") or "").strip(),
        "quantity": quantity,
        "quantity_unit": str(payload.get("quantity_unit") or "").strip(),
        "drug_results": dumps(results),
        "judgement": verdict["judgement"],
        "risk_level": verdict["risk_level"],
        "exceed_items": dumps(verdict["exceed_items"]),
        "report_no": str(payload.get("report_no") or "").strip(),
        "detector": str(payload.get("detector") or "").strip(),
        "remark": str(payload.get("remark") or "").strip(),
        "created_by": operator,
        "created_at": now,
        "updated_at": now,
    }
    extras = payload.get("extras") or {}
    if isinstance(extras, dict):
        for label, col in extra_map.items():
            cols[col] = str(extras.get(label, "") or "")

    names = list(cols.keys())
    placeholders = ", ".join("?" for _ in names)
    cur = c.execute(
        f"INSERT INTO detection_records ({', '.join(names)}) VALUES ({placeholders})",
        [cols[n] for n in names],
    )
    new_id = int(cur.lastrowid)
    row = fetch_one(
        c,
        """
        SELECT r.*, s.name AS subject_name
        FROM detection_records r LEFT JOIN subjects s ON s.id = r.subject_id
        WHERE r.id = ?
        """,
        (new_id,),
    )
    return _public(row or {}, drugs)


def _auto_record_no(c: sqlite3.Connection, stage: str) -> str:
    """自动生成检测编号：环节前缀 + 日期 + 序号。

    序号取「当天该环节已有的最大序号 + 1」，**不能**用 COUNT+1 ——
    中间删过记录时 COUNT 会回退，导致新编号与旧记录撞号。
    """
    prefix = {
        C.STAGE_SEEDLING: "MZ",
        C.STAGE_AQUACULTURE: "YZ",
        C.STAGE_PROCESSING: "JG",
        C.STAGE_STORAGE: "ZY",
        C.STAGE_MARKET: "SC",
    }.get(stage, "CY")
    today = datetime.now().strftime("%Y%m%d")
    like = f"{prefix}{today}%"
    row = c.execute(
        "SELECT record_no FROM detection_records WHERE record_no LIKE ? "
        "ORDER BY record_no DESC LIMIT 1",
        (like,),
    ).fetchone()
    max_seq = 0
    if row:
        tail = str(row[0])[len(prefix) + len(today):]
        try:
            max_seq = int(tail)
        except ValueError:
            max_seq = 0
    # 再兜一层：万一库里存着非标准编号，逐个探测下一个可用序号
    seq = max_seq
    while True:
        seq += 1
        candidate = f"{prefix}{today}{seq:03d}"
        exists = c.execute(
            "SELECT 1 FROM detection_records WHERE record_no = ?", (candidate,)
        ).fetchone()
        if not exists:
            return candidate


def update_record(
    c: sqlite3.Connection, record_id: int, payload: Dict[str, Any]
) -> Dict[str, Any]:
    """修改检测数据（药物结果变更会重新判定）。"""
    row = fetch_one(c, "SELECT * FROM detection_records WHERE id = ?", (record_id,))
    if row is None:
        raise RecordError("检测数据不存在")

    stage = str(payload.get("stage") or row["stage"])
    if not C.is_valid_stage(stage):
        raise RecordError(f"无效的环节：{stage}")
    ensure_extra_columns(c, stage)
    extra_map = _extra_column_map(stage)

    sets: List[str] = []
    params: List[Any] = []

    simple = {
        "sample_no": "sample_no",
        "sample_name": "sample_name",
        "sample_date": "sample_date",
        "species": "species",
        "origin": "origin",
        "batch_no": "batch_no",
        "quantity_unit": "quantity_unit",
        "report_no": "report_no",
        "detector": "detector",
        "remark": "remark",
    }
    for key, col in simple.items():
        if key in payload:
            sets.append(f"{col} = ?")
            params.append(str(payload[key] or "").strip())

    if "quantity" in payload:
        raw = payload["quantity"]
        try:
            sets.append("quantity = ?")
            params.append(float(raw) if raw not in (None, "") else None)
        except (TypeError, ValueError):
            pass

    if "subject_name" in payload or "subject_id" in payload:
        if payload.get("subject_id") not in (None, ""):
            sets.append("subject_id = ?")
            params.append(int(payload["subject_id"]))
        else:
            sets.append("subject_id = ?")
            params.append(
                _resolve_subject(
                    c,
                    str(payload.get("subject_name") or ""),
                    str(payload.get("subject_type") or ""),
                )
            )

    if "drug_results" in payload:
        results = _build_results(c, payload)
        verdict = judge_results(results, drug_map(c))
        sets.extend(["drug_results = ?", "judgement = ?", "risk_level = ?", "exceed_items = ?"])
        params.extend(
            [
                dumps(results),
                verdict["judgement"],
                verdict["risk_level"],
                dumps(verdict["exceed_items"]),
            ]
        )

    extras = payload.get("extras")
    if isinstance(extras, dict):
        for label, col in extra_map.items():
            if label in extras:
                sets.append(f"{col} = ?")
                params.append(str(extras[label] or ""))

    if not sets:
        return get_record(c, record_id) or {}

    sets.append("updated_at = ?")
    params.append(_now())
    params.append(record_id)
    c.execute(f"UPDATE detection_records SET {', '.join(sets)} WHERE id = ?", params)
    return get_record(c, record_id) or {}


def delete_record(c: sqlite3.Connection, record_id: int) -> None:
    """删除检测数据（连带清理其预警与溯源关联）。"""
    cur = c.execute("DELETE FROM detection_records WHERE id = ?", (record_id,))
    if cur.rowcount == 0:
        raise RecordError("检测数据不存在")
    # 关联表是「检测数据」的下游，源数据没了它们就成了孤儿
    c.execute("DELETE FROM alerts WHERE record_id = ?", (record_id,))
    c.execute(
        "DELETE FROM trace_links WHERE from_record_id = ? OR to_record_id = ?",
        (record_id, record_id),
    )


def delete_records(c: sqlite3.Connection, record_ids: Sequence[int]) -> int:
    """批量删除（连带清理预警与溯源关联）。"""
    if not record_ids:
        return 0
    marks = ", ".join("?" for _ in record_ids)
    params = list(record_ids)
    cur = c.execute(f"DELETE FROM detection_records WHERE id IN ({marks})", params)
    c.execute(f"DELETE FROM alerts WHERE record_id IN ({marks})", params)
    c.execute(
        f"DELETE FROM trace_links WHERE from_record_id IN ({marks}) "
        f"OR to_record_id IN ({marks})",
        params + params,
    )
    return cur.rowcount


# ---------------------------------------------------------------- 导入模板


def build_import_template(stage: str) -> Dict[str, Any]:
    """生成某环节的导入模板结构（列定义 + 示例行 + 字段说明）。"""
    if not C.is_valid_stage(stage):
        raise RecordError(f"无效的环节：{stage}")
    meta = C.STAGE_MAP[stage]
    with tx() as c:
        drugs = enabled_drugs(c)

    columns: List[Dict[str, Any]] = []
    for label in C.BASE_IMPORT_COLUMNS:
        columns.append({"key": label, "label": label, "type": "text", "required": label in ("样品名称",)})
    for label in meta["import_extra_columns"]:
        columns.append({"key": label, "label": label, "type": "text"})
    for d in drugs:
        columns.append(
            {
                "key": d["code"],
                "label": d["name"],
                "type": "drug",
                "unit": d["unit"],
                "limit": d["limit_value"],
                "forbidden": bool(d["is_forbidden"]),
                "note": "未检出填「未检出」或留空" if d["is_forbidden"] else f"限量 {d['limit_value']} {d['unit']}",
            }
        )

    sample: Dict[str, Any] = {
        "样品名称": "大黄鱼",
        "抽样日期": "2026-11-08",
        "被抽样单位名称": "示例水产养殖有限公司",
        "品种": "大黄鱼",
        "产地": "福建宁德",
        "批次号": "B20261108-01",
        "数量": 25,
        "数量单位": "kg",
        "检测机构": "示例检测中心",
    }
    for label in meta["import_extra_columns"]:
        sample[label] = ""
    for d in drugs:
        sample[d["name"]] = "未检出" if d["is_forbidden"] else 0

    return {
        "stage": stage,
        "stage_label": meta["label"],
        "columns": columns,
        "sample_row": sample,
        "caliber": meta["stat_caliber"],
        "instructions": [
            "首行为表头，列名需与字典参数名称一致（也支持别名，导入时自动识别）。",
            "禁用药未检出请填「未检出」或留空；检出即判定为不合格。",
            "同一环节内「检测编号」不可重复；留空时系统按「环节前缀+日期+序号」自动生成。",
            "「被抽样单位名称」填写的单位不存在时会自动建档，可在主体信息中补充完善。",
        ],
    }

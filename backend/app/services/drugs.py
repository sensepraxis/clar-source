"""药品字典 —— 检测数据宽表的列定义。

需求要点
--------
「检测数据宽表需覆盖孔雀石绿、氯霉素、地西泮、硝基呋喃类、恩诺沙星等
**5 种以上**参数等常见药残指标，并采用**字典表管理**以支持后续药物项目的动态扩展。」

因此：
- 药物参数不写死在表结构里，而是存在 ``drug_items`` 字典表；
- 检测数据的药物结果以 JSON 存在 ``detection_records.drug_results``，
  形如 ``{"malachite_green": {"value": 12.0, "nd": false}}``；
- 字典增删改后，**宽表的列、导入模板、统计口径自动跟着变**，业务代码零改动；
- 字典里的「限量值 / 是否禁用药」直接参与判定与预警计算。

判定规则
--------
- **禁用药**（``is_forbidden=1``）：检出即不合格（不得检出）；
- **限用药物**：实测值 > 限量值 即超标；
- 风险等级：
    - ``severe`` —— 检出禁用药，或超标倍数 ≥ 2；
    - ``warn``   —— 超标（1 ≤ 倍数 < 2）；
    - ``watch``  —— 接近限量（0.8 ≤ 倍数 < 1）；
    - ``normal`` —— 其余。
"""
from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional, Sequence

from app.core.logger import get_logger
from app.services.db import dumps, fetch_all, fetch_one, loads, tx

logger = get_logger(__name__)


class DrugError(Exception):
    """字典操作失败。"""


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


# ---------------------------------------------------------------- 内置字典

# 内置药物参数（首次启动播种；之后以数据库为准）
BUILTIN_DRUGS: List[Dict[str, Any]] = [
    {
        "code": "malachite_green",
        "name": "孔雀石绿",
        "aliases": "孔雀石绿,碱性绿,malachite green,malachite_green",
        "category": "禁用药",
        "unit": "μg/kg",
        "limit_value": None,
        "limit_basis": "农业农村部公告第 194 号 / GB 31650-2019",
        "is_forbidden": 1,
        "detection_method": "LC-MS/MS",
        "sort_order": 10,
    },
    {
        "code": "chloramphenicol",
        "name": "氯霉素",
        "aliases": "氯霉素,chloramphenicol,chlormphenicol",
        "category": "禁用药",
        "unit": "μg/kg",
        "limit_value": None,
        "limit_basis": "农业农村部公告第 194 号 / GB 31650-2019",
        "is_forbidden": 1,
        "detection_method": "LC-MS/MS",
        "sort_order": 20,
    },
    {
        "code": "diazepam",
        "name": "地西泮",
        "aliases": "地西泮,diazepam,安定",
        "category": "限用药物",
        "unit": "μg/kg",
        "limit_value": 2.0,
        "limit_basis": "GB 31650-2019 食品安全国家标准 食品中兽药最大残留限量",
        "is_forbidden": 0,
        "detection_method": "LC-MS/MS",
        "sort_order": 30,
    },
    {
        "code": "nitrofuran_total",
        "name": "硝基呋喃类(总量)",
        "aliases": "硝基呋喃,硝基呋喃类,呋喃唑酮,呋喃妥因,呋喃西林,呋喃丹,nitrofuran,nitrofurazone,furaltadone,nitrofurantoin",
        "category": "禁用药",
        "unit": "μg/kg",
        "limit_value": None,
        "limit_basis": "农业农村部公告第 194 号（禁用药）",
        "is_forbidden": 1,
        "detection_method": "LC-MS/MS（代谢物）",
        "sort_order": 40,
    },
    {
        "code": "enrofloxacin",
        "name": "恩诺沙星",
        "aliases": "恩诺沙星,enrofloxacin,环丙沙星,ciprofloxacin",
        "category": "常规用药",
        "unit": "μg/kg",
        "limit_value": 100.0,
        "limit_basis": "GB 31650-2019 水产动物最大残留限量",
        "is_forbidden": 0,
        "detection_method": "LC-MS/MS",
        "sort_order": 50,
    },
    {
        "code": "oxytetracycline",
        "name": "土霉素",
        "aliases": "土霉素,氧四环素,oxytetracycline,terramycin",
        "category": "常规用药",
        "unit": "μg/kg",
        "limit_value": 100.0,
        "limit_basis": "GB 31650-2019 水产动物最大残留限量",
        "is_forbidden": 0,
        "detection_method": "LC-MS/MS",
        "sort_order": 60,
    },
    {
        "code": "tetracycline",
        "name": "四环素",
        "aliases": "四环素,tetracycline",
        "category": "常规用药",
        "unit": "μg/kg",
        "limit_value": 100.0,
        "limit_basis": "GB 31650-2019 水产动物最大残留限量",
        "is_forbidden": 0,
        "detection_method": "LC-MS/MS",
        "sort_order": 70,
    },
    {
        "code": "sulfamethazine",
        "name": "磺胺甲噁唑",
        "aliases": "磺胺甲噁唑,磺胺甲氧嘧啶,sulfamethoxazole,smz,磺胺类",
        "category": "常规用药",
        "unit": "μg/kg",
        "limit_value": 100.0,
        "limit_basis": "GB 31650-2019 水产动物最大残留限量",
        "is_forbidden": 0,
        "detection_method": "LC-MS/MS",
        "sort_order": 80,
    },
    {
        "code": "florfenicol",
        "name": "氟苯尼考",
        "aliases": "氟苯尼考,florfenicol",
        "category": "常规用药",
        "unit": "μg/kg",
        "limit_value": 1000.0,
        "limit_basis": "GB 31650-2019 水产动物最大残留限量",
        "is_forbidden": 0,
        "detection_method": "LC-MS/MS",
        "sort_order": 90,
    },
    {
        "code": "chloride",
        "name": "氯霉素类(氢氯霉素)",
        "aliases": "氢氯霉素,氯霉素类,florfenicol amine",
        "category": "禁用药",
        "unit": "μg/kg",
        "limit_value": None,
        "limit_basis": "农业农村部公告第 194 号",
        "is_forbidden": 1,
        "detection_method": "LC-MS/MS",
        "sort_order": 100,
    },
]


# ---------------------------------------------------------------- 读写


def seed_builtin_drugs() -> int:
    """把内置药物播种进字典表（已存在则跳过）。返回新增条数。"""
    added = 0
    with tx() as c:
        for item in BUILTIN_DRUGS:
            exists = c.execute(
                "SELECT id FROM drug_items WHERE code = ?", (item["code"],)
            ).fetchone()
            if exists:
                continue
            now = _now()
            c.execute(
                """
                INSERT INTO drug_items
                    (code, name, aliases, category, unit, limit_value, limit_basis,
                     is_forbidden, detection_method, sort_order, enabled,
                     created_at, updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?)
                """,
                (
                    item["code"],
                    item["name"],
                    item["aliases"],
                    item["category"],
                    item["unit"],
                    item["limit_value"],
                    item["limit_basis"],
                    item["is_forbidden"],
                    item["detection_method"],
                    item["sort_order"],
                    now,
                    now,
                ),
            )
            added += 1
    if added:
        logger.info("已播种内置药物参数 %d 项", added)
    return added


def list_drugs(
    c: sqlite3.Connection, include_disabled: bool = True
) -> List[Dict[str, Any]]:
    """列出字典条目（按 sort_order 排序）。"""
    sql = (
        "SELECT * FROM drug_items"
        + ("" if include_disabled else " WHERE enabled = 1")
        + " ORDER BY sort_order, id"
    )
    return fetch_all(c, sql)


def enabled_drugs(c: sqlite3.Connection) -> List[Dict[str, Any]]:
    """启用的药物（用于判定、统计、宽表列）。"""
    return fetch_all(
        c, "SELECT * FROM drug_items WHERE enabled = 1 ORDER BY sort_order, id"
    )


def drug_map(c: sqlite3.Connection) -> Dict[str, Dict[str, Any]]:
    """code -> 字典条目。"""
    return {d["code"]: d for d in enabled_drugs(c)}


def get_drug(c: sqlite3.Connection, code: str) -> Optional[Dict[str, Any]]:
    return fetch_one(c, "SELECT * FROM drug_items WHERE code = ?", (code,))


def create_drug(payload: Dict[str, Any]) -> Dict[str, Any]:
    """新增字典条目。"""
    code = str(payload.get("code") or "").strip()
    name = str(payload.get("name") or "").strip()
    if not code:
        raise DrugError("参数编码不能为空")
    if not name:
        raise DrugError("参数名称不能为空")
    now = _now()
    with tx() as c:
        if c.execute("SELECT 1 FROM drug_items WHERE code = ?", (code,)).fetchone():
            raise DrugError(f"参数编码「{code}」已存在")
        limit_value = payload.get("limit_value")
        limit_value = float(limit_value) if limit_value not in (None, "") else None
        cur = c.execute(
            """
            INSERT INTO drug_items
                (code, name, aliases, category, unit, limit_value, limit_basis,
                 is_forbidden, detection_method, sort_order, enabled,
                 created_at, updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                code,
                name,
                str(payload.get("aliases") or ""),
                str(payload.get("category") or "常规用药"),
                str(payload.get("unit") or "μg/kg"),
                limit_value,
                str(payload.get("limit_basis") or ""),
                1 if payload.get("is_forbidden") else 0,
                str(payload.get("detection_method") or ""),
                int(payload.get("sort_order") or 0),
                1 if payload.get("enabled", True) else 0,
                now,
                now,
            ),
        )
        new_id = cur.lastrowid
        row = fetch_one(c, "SELECT * FROM drug_items WHERE id = ?", (new_id,))
    return row or {}


def update_drug(code: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """修改字典条目。"""
    with tx() as c:
        existing = get_drug(c, code)
        if existing is None:
            raise DrugError(f"参数「{code}」不存在")
        sets: List[str] = []
        params: List[Any] = []
        mapping = {
            "name": "name",
            "aliases": "aliases",
            "category": "category",
            "unit": "unit",
            "limit_basis": "limit_basis",
            "detection_method": "detection_method",
        }
        for key, col in mapping.items():
            if key in payload:
                sets.append(f"{col} = ?")
                params.append(str(payload[key] or ""))
        if "limit_value" in payload:
            raw = payload["limit_value"]
            sets.append("limit_value = ?")
            params.append(float(raw) if raw not in (None, "") else None)
        if "is_forbidden" in payload:
            sets.append("is_forbidden = ?")
            params.append(1 if payload["is_forbidden"] else 0)
        if "sort_order" in payload:
            sets.append("sort_order = ?")
            params.append(int(payload["sort_order"] or 0))
        if "enabled" in payload:
            sets.append("enabled = ?")
            params.append(1 if payload["enabled"] else 0)
        if not sets:
            return existing
        sets.append("updated_at = ?")
        params.append(_now())
        params.append(code)
        c.execute(f"UPDATE drug_items SET {', '.join(sets)} WHERE code = ?", params)
        row = fetch_one(c, "SELECT * FROM drug_items WHERE code = ?", (code,))
    return row or {}


def delete_drug(code: str) -> None:
    """删除字典条目（同时从已有检测数据里摘掉该参数的结果）。"""
    with tx() as c:
        if get_drug(c, code) is None:
            raise DrugError(f"参数「{code}」不存在")
        rows = c.execute(
            "SELECT id, drug_results FROM detection_records"
        ).fetchall()
        for r in rows:
            results = loads(r["drug_results"], {}) or {}
            if code in results:
                results.pop(code, None)
                c.execute(
                    "UPDATE detection_records SET drug_results = ? WHERE id = ?",
                    (dumps(results), r["id"]),
                )
        c.execute("DELETE FROM drug_items WHERE code = ?", (code,))


# ---------------------------------------------------------------- 判定


def judge_results(
    results: Dict[str, Any], drugs: Dict[str, Dict[str, Any]]
) -> Dict[str, Any]:
    """按字典判定检测结果。

    Args:
        results: ``{drug_code: {"value": float|None, "nd": bool}}``
        drugs: ``code -> 字典条目``

    Returns:
        ``{"judgement": "合格"/"不合格"/"未判定",
           "risk_level": "normal"/"watch"/"warn"/"severe",
           "exceed_items": [{code, name, value, limit, ratio, forbidden}],
           "max_ratio": float}``
    """
    exceed: List[Dict[str, Any]] = []
    max_ratio = 0.0
    has_measurement = False

    for code, item in drugs.items():
        entry = results.get(code)
        if entry is None:
            continue
        value = entry.get("value")
        nd = bool(entry.get("nd"))
        if nd or value in (None, ""):
            continue
        try:
            value = float(value)
        except (TypeError, ValueError):
            continue
        has_measurement = True
        if item.get("is_forbidden"):
            if value > 0:
                exceed.append(
                    {
                        "code": code,
                        "name": item.get("name", code),
                        "value": value,
                        "limit": None,
                        "ratio": None,
                        "forbidden": True,
                        "unit": item.get("unit", ""),
                    }
                )
            continue
        limit = item.get("limit_value")
        if limit in (None, ""):
            continue
        limit = float(limit)
        if limit <= 0:
            continue
        ratio = value / limit
        if ratio > max_ratio:
            max_ratio = ratio
        if value > limit:
            exceed.append(
                {
                    "code": code,
                    "name": item.get("name", code),
                    "value": value,
                    "limit": limit,
                    "ratio": round(ratio, 3),
                    "forbidden": False,
                    "unit": item.get("unit", ""),
                }
            )

    if not has_measurement:
        judgement = "未判定"
        risk = "normal"
    elif exceed:
        judgement = "不合格"
        forbidden_hit = any(x["forbidden"] for x in exceed)
        if forbidden_hit:
            risk = "severe"
        else:
            worst = max((x.get("ratio") or 0) for x in exceed)
            risk = "severe" if worst >= 2 else "warn"
    else:
        judgement = "合格"
        if max_ratio >= 0.8:
            risk = "watch"
        else:
            risk = "normal"

    return {
        "judgement": judgement,
        "risk_level": risk,
        "exceed_items": exceed,
        "max_ratio": round(max_ratio, 3),
    }


def resolve_by_alias(
    name: str, drugs: Sequence[Dict[str, Any]]
) -> Optional[str]:
    """按参数名 / 别名把导入文件里的列名映射到字典 code。"""
    if not name:
        return None
    key = str(name).strip()
    for d in drugs:
        if d.get("name") == key or d.get("code") == key:
            return d["code"]
    for d in drugs:
        aliases = [a.strip() for a in str(d.get("aliases") or "").split(",")]
        if key in aliases:
            return d["code"]
    # 宽松包含匹配：列名里带了参数名（如「孔雀石绿(μg/kg)」）
    for d in drugs:
        label = str(d.get("name") or "")
        if label and label in key:
            return d["code"]
    return None

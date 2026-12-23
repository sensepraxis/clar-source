"""主体信息 —— 被抽样单位与生产流通链条上的主体档案。

溯源链路需要「检测数据 — 主体信息 — 生产流通路径」三者对得上：
检测数据里存的是主体 id（``subject_id``），主体表里存的是名称、类型、
所属流通链条与角色。于是同一主体在不同环节的多条检测数据天然聚成一条链。

主体可以手工建档，也可以在导入检测数据时按「被抽样单位名称」自动建档。
"""
from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional

from app.services import constants as C
from app.services.db import fetch_all, fetch_one, loads, tx


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def list_subjects(
    c: sqlite3.Connection,
    keyword: str = "",
    subject_type: str = "",
    chain_name: str = "",
    page: int = 1,
    page_size: int = 20,
) -> Dict[str, Any]:
    """主体列表（带各环节检测批次统计）。"""
    where: List[str] = ["1=1"]
    params: List[Any] = []
    if keyword:
        where.append("(s.name LIKE ? OR s.credit_code LIKE ? OR s.region LIKE ?)")
        like = f"%{keyword}%"
        params.extend([like] * 3)
    if subject_type:
        where.append("s.subject_type = ?")
        params.append(subject_type)
    if chain_name:
        where.append("s.chain_name = ?")
        params.append(chain_name)
    where_sql = " AND ".join(where)

    total = c.execute(
        f"SELECT COUNT(*) FROM subjects s WHERE {where_sql}", params
    ).fetchone()[0]
    offset = max(0, (page - 1) * page_size)
    rows = fetch_all(
        c,
        f"""
        SELECT s.*,
               (SELECT COUNT(*) FROM detection_records r WHERE r.subject_id = s.id) AS record_count,
               (SELECT COUNT(*) FROM detection_records r
                 WHERE r.subject_id = s.id AND r.judgement = '不合格') AS failed_count
        FROM subjects s
        WHERE {where_sql}
        ORDER BY record_count DESC, s.id DESC
        LIMIT ? OFFSET ?
        """,
        [*params, page_size, offset],
    )
    for r in rows:
        r["stage"] = C.SUBJECT_TYPE_STAGE.get(r.get("subject_type", ""), "")
        r["stage_label"] = C.STAGE_MAP.get(r["stage"], {}).get("short", "")

    chains = [
        r["chain_name"]
        for r in fetch_all(
            c,
            "SELECT DISTINCT chain_name FROM subjects WHERE chain_name != '' ORDER BY chain_name",
        )
    ]
    return {
        "items": rows,
        "total": total,
        "page": page,
        "page_size": page_size,
        "chains": chains,
        "subject_types": C.SUBJECT_TYPES,
    }


def get_subject(c: sqlite3.Connection, subject_id: int) -> Optional[Dict[str, Any]]:
    """主体详情 + 该主体在各环节的检测记录（生产流通路径）。"""
    row = fetch_one(c, "SELECT * FROM subjects WHERE id = ?", (subject_id,))
    if row is None:
        return None
    records = fetch_all(
        c,
        """
        SELECT r.*, s.name AS subject_name
        FROM detection_records r LEFT JOIN subjects s ON s.id = r.subject_id
        WHERE r.subject_id = ?
        ORDER BY r.sample_date DESC, r.id DESC
        """,
        (subject_id,),
    )
    for r in records:
        r["stage_label"] = C.STAGE_MAP.get(r.get("stage", ""), {}).get("short", "")
        r["exceed_items"] = loads(r.get("exceed_items"), []) or []
    row["records"] = records
    row["stage"] = C.SUBJECT_TYPE_STAGE.get(row.get("subject_type", ""), "")
    row["stage_label"] = C.STAGE_MAP.get(row["stage"], {}).get("short", "")
    return row


def create_subject(payload: Dict[str, Any]) -> Dict[str, Any]:
    """新建主体。"""
    name = str(payload.get("name") or "").strip()
    if not name:
        raise ValueError("主体名称不能为空")
    now = _now()
    with tx() as c:
        cur = c.execute(
            """
            INSERT INTO subjects
                (name, subject_type, credit_code, region, address, contact,
                 phone, chain_name, chain_role, remark, created_at, updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                name,
                str(payload.get("subject_type") or ""),
                str(payload.get("credit_code") or ""),
                str(payload.get("region") or ""),
                str(payload.get("address") or ""),
                str(payload.get("contact") or ""),
                str(payload.get("phone") or ""),
                str(payload.get("chain_name") or ""),
                str(payload.get("chain_role") or ""),
                str(payload.get("remark") or ""),
                now,
                now,
            ),
        )
        return fetch_one(c, "SELECT * FROM subjects WHERE id = ?", (cur.lastrowid,)) or {}


def update_subject(subject_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
    """修改主体。"""
    fields = (
        "name",
        "subject_type",
        "credit_code",
        "region",
        "address",
        "contact",
        "phone",
        "chain_name",
        "chain_role",
        "remark",
    )
    sets: List[str] = []
    params: List[Any] = []
    for f in fields:
        if f in payload:
            sets.append(f"{f} = ?")
            params.append(str(payload[f] or "").strip())
    if not sets:
        with tx() as c:
            return fetch_one(c, "SELECT * FROM subjects WHERE id = ?", (subject_id,)) or {}
    sets.append("updated_at = ?")
    params.append(_now())
    params.append(subject_id)
    with tx() as c:
        c.execute(f"UPDATE subjects SET {', '.join(sets)} WHERE id = ?", params)
        return fetch_one(c, "SELECT * FROM subjects WHERE id = ?", (subject_id,)) or {}


def delete_subject(subject_id: int) -> None:
    """删除主体（检测数据的 subject_id 置空，历史数据保留）。"""
    with tx() as c:
        cur = c.execute("DELETE FROM subjects WHERE id = ?", (subject_id,))
        if cur.rowcount == 0:
            raise ValueError("主体不存在")

"""预警引擎 —— 从检测数据自动生成预警工单。

四类预警
--------
=============  ==========================================================
类型            触发条件
=============  ==========================================================
forbidden      检出禁用药（孔雀石绿 / 氯霉素 / 硝基呋喃类 …）
exceed         常规药物超出限量值
near_limit     实测值达到限量值的 80%~100%（关注）
trace_spread   同一条溯源链上「上游合格、下游不合格」的残留扩散
=============  ==========================================================

工单可由管理员处置（处置 / 忽略），处置记录留痕。
"""
from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional

from app.services import constants as C
from app.services.db import fetch_all, fetch_one, loads, tx
from app.services.drugs import drug_map


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _level_for_exceed(item: Dict[str, Any]) -> str:
    if item.get("forbidden"):
        return "severe"
    ratio = item.get("ratio") or 0
    return "severe" if ratio >= 2 else "warn"


def _level_for_near(ratio: float) -> str:
    return "watch"


def scan_record(c: sqlite3.Connection, record_id: int) -> List[Dict[str, Any]]:
    """扫描单条检测数据，生成预警工单（去重）。"""
    row = fetch_one(
        c,
        """
        SELECT r.*, s.name AS subject_name
        FROM detection_records r LEFT JOIN subjects s ON s.id = r.subject_id
        WHERE r.id = ?
        """,
        (record_id,),
    )
    if row is None:
        return []
    drugs = drug_map(c)
    exceed = loads(row.get("exceed_items"), []) or []
    results = loads(row.get("drug_results"), {}) or {}
    now = _now()
    created: List[Dict[str, Any]] = []

    for item in exceed:
        if not isinstance(item, dict):
            continue
        code = str(item.get("code") or "")
        alert_type = "forbidden" if item.get("forbidden") else "exceed"
        level = _level_for_exceed(item)
        title = (
            f"{C.STAGE_MAP.get(row['stage'], {}).get('short', row['stage'])}环节"
            f"检出{'禁用药 ' if item.get('forbidden') else '超标 '}"
            f"{item.get('name')}"
        )
        detail = (
            f"样品「{row.get('sample_name') or '-'}」（编号 {row.get('record_no')}），"
            f"被抽样单位「{row.get('subject_name') or '-'}」，"
            f"实测 {item.get('value')} {item.get('unit') or ''}"
            + (
                f"，限量 {item.get('limit')} {item.get('unit') or ''}（超标 {item.get('ratio')} 倍）"
                if item.get("limit") is not None
                else "，属禁用药，不得检出"
            )
        )
        exists = c.execute(
            """
            SELECT id FROM alerts
            WHERE record_id = ? AND drug_code = ? AND alert_type = ? AND status != 'ignored'
            """,
            (record_id, code, alert_type),
        ).fetchone()
        if exists:
            continue
        cur = c.execute(
            """
            INSERT INTO alerts
                (record_id, level, alert_type, title, detail, drug_code, stage,
                 subject_id, status, created_at)
            VALUES (?,?,?,?,?,?,?,?,'open',?)
            """,
            (
                record_id,
                level,
                alert_type,
                title,
                detail,
                code,
                row.get("stage"),
                row.get("subject_id"),
                now,
            ),
        )
        created.append({"id": int(cur.lastrowid), "level": level, "title": title})

    # 接近限量的关注项
    for code, entry in results.items():
        if not isinstance(entry, dict) or entry.get("nd"):
            continue
        value = entry.get("value")
        if value in (None, ""):
            continue
        meta = drugs.get(code)
        if not meta or meta.get("is_forbidden"):
            continue
        limit = meta.get("limit_value")
        if limit in (None, "") or float(limit) <= 0:
            continue
        try:
            ratio = float(value) / float(limit)
        except (TypeError, ValueError):
            continue
        if not (0.8 <= ratio < 1.0):
            continue
        exists = c.execute(
            """
            SELECT id FROM alerts
            WHERE record_id = ? AND drug_code = ? AND alert_type = 'near_limit'
            """,
            (record_id, code),
        ).fetchone()
        if exists:
            continue
        title = f"接近限量：{meta.get('name')}"
        detail = (
            f"样品「{row.get('sample_name') or '-'}」实测 {value} {meta.get('unit') or ''}，"
            f"限量 {limit} {meta.get('unit') or ''}，已达限量的 {round(ratio * 100, 1)}%"
        )
        cur = c.execute(
            """
            INSERT INTO alerts
                (record_id, level, alert_type, title, detail, drug_code, stage,
                 subject_id, status, created_at)
            VALUES (?,?,?,?,?,?,?,?,'open',?)
            """,
            (
                record_id,
                _level_for_near(ratio),
                "near_limit",
                title,
                detail,
                code,
                row.get("stage"),
                row.get("subject_id"),
                now,
            ),
        )
        created.append({"id": int(cur.lastrowid), "level": "watch", "title": title})

    return created


def rescan_all(c: sqlite3.Connection) -> int:
    """全量重扫（字典限量值调整后调用）。"""
    rows = fetch_all(c, "SELECT id FROM detection_records")
    n = 0
    for r in rows:
        n += len(scan_record(c, int(r["id"])))
    return n


def list_alerts(
    c: sqlite3.Connection,
    status: str = "",
    level: str = "",
    stage: str = "",
    alert_type: str = "",
    page: int = 1,
    page_size: int = 20,
) -> Dict[str, Any]:
    """预警工单列表。"""
    where: List[str] = ["1=1"]
    params: List[Any] = []
    if status:
        where.append("a.status = ?")
        params.append(status)
    if level:
        where.append("a.level = ?")
        params.append(level)
    if stage:
        where.append("a.stage = ?")
        params.append(stage)
    if alert_type:
        where.append("a.alert_type = ?")
        params.append(alert_type)
    where_sql = " AND ".join(where)

    total = c.execute(
        f"SELECT COUNT(*) FROM alerts a WHERE {where_sql}", params
    ).fetchone()[0]
    offset = max(0, (page - 1) * page_size)
    rows = fetch_all(
        c,
        f"""
        SELECT a.*, r.record_no, r.sample_name, r.sample_date, r.subject_id,
               s.name AS subject_name
        FROM alerts a
        LEFT JOIN detection_records r ON r.id = a.record_id
        LEFT JOIN subjects s ON s.id = a.subject_id
        WHERE {where_sql}
        ORDER BY
            CASE a.status WHEN 'open' THEN 0 ELSE 1 END,
            CASE a.level WHEN 'severe' THEN 0 WHEN 'warn' THEN 1 WHEN 'watch' THEN 2 ELSE 3 END,
            a.created_at DESC
        LIMIT ? OFFSET ?
        """,
        [*params, page_size, offset],
    )
    items = []
    for r in rows:
        items.append(
            {
                "id": r.get("id"),
                "record_id": r.get("record_id"),
                "level": r.get("level"),
                "level_label": C.ALERT_LEVELS.get(r.get("level", ""), {}).get("label", ""),
                "alert_type": r.get("alert_type"),
                "title": r.get("title"),
                "detail": r.get("detail"),
                "drug_code": r.get("drug_code"),
                "stage": r.get("stage"),
                "stage_label": C.STAGE_MAP.get(r.get("stage", ""), {}).get("short", ""),
                "subject_id": r.get("subject_id"),
                "subject_name": r.get("subject_name") or "",
                "record_no": r.get("record_no") or "",
                "sample_name": r.get("sample_name") or "",
                "sample_date": r.get("sample_date") or "",
                "status": r.get("status"),
                "handler": r.get("handler") or "",
                "handled_at": r.get("handled_at") or "",
                "handle_note": r.get("handle_note") or "",
                "created_at": r.get("created_at"),
            }
        )

    stats = {
        "open": c.execute(
            "SELECT COUNT(*) FROM alerts WHERE status='open'"
        ).fetchone()[0],
        "severe": c.execute(
            "SELECT COUNT(*) FROM alerts WHERE level='severe' AND status='open'"
        ).fetchone()[0],
        "warn": c.execute(
            "SELECT COUNT(*) FROM alerts WHERE level='warn' AND status='open'"
        ).fetchone()[0],
        "watch": c.execute(
            "SELECT COUNT(*) FROM alerts WHERE level='watch' AND status='open'"
        ).fetchone()[0],
        "handled": c.execute(
            "SELECT COUNT(*) FROM alerts WHERE status='handled'"
        ).fetchone()[0],
        "total": total,
    }
    return {"items": items, "total": total, "page": page, "page_size": page_size, "stats": stats}


def handle_alert(
    c: sqlite3.Connection,
    alert_id: int,
    status: str,
    operator: str,
    note: str = "",
) -> Dict[str, Any]:
    """处置预警工单。"""
    if status not in ("handled", "ignored", "open"):
        raise ValueError("无效的处置状态")
    now = _now()
    cur = c.execute(
        """
        UPDATE alerts
        SET status = ?, handler = ?, handled_at = ?, handle_note = ?
        WHERE id = ?
        """,
        (status, operator, now if status != "open" else None, note, alert_id),
    )
    if cur.rowcount == 0:
        raise ValueError("预警工单不存在")
    return fetch_one(c, "SELECT * FROM alerts WHERE id = ?", (alert_id,)) or {}

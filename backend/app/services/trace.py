"""溯源关联 —— 可选关联、规则配置、逆向追踪、解除关联与日志。

需求要点
--------
> 不强制补全所有数据，但提供关联规则配置（如样品名称+抽样日期+被抽样单位名称匹配）。
> 管理员可确认建立「检测数据—主体信息—生产流通路径」的数据链。
> 系统需支持从市场端向苗种端的逆向追溯路径展示，标注各环节检测结果，并允许解除关联且写入日志。

实现要点
--------
1. **规则可配置**：``link_rules`` 表声明「从哪个环节到哪个环节、拿哪些字段做匹配、
   全等还是任一」。默认内置「样品名称+抽样日期+被抽样单位名称」的全等规则。
2. **候选生成**：按规则在相邻环节之间找出可能对应的记录对，打分排序。
   **不自动建立**——只产出候选，等管理员确认（需求明确「管理员可确认建立」）。
3. **数据链**：``trace_links`` 记录「上游记录 → 下游记录」的边，
   确认后参与逆向追踪。
4. **逆向追踪**：从市场端（或任意环节）出发，沿 ``trace_links`` 递归回溯到苗种端，
   路径上标注每个环节的检测结果（判定 / 风险 / 超标参数）。
5. **解除关联 + 日志**：``trace_logs`` 记录 create / confirm / reject / unlink /
   auto_match 全过程，含操作人、时间、命中字段。
"""
from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from app.core.logger import get_logger
from app.services import constants as C
from app.services.db import dumps, fetch_all, fetch_one, loads, tx

logger = get_logger(__name__)

# ---------------------------------------------------------------- 默认规则

DEFAULT_RULES: List[Dict[str, Any]] = [
    {
        "name": "同名同日同单位匹配",
        "from_stage": C.STAGE_AQUACULTURE,
        "to_stage": C.STAGE_PROCESSING,
        "match_fields": ["sample_name", "sample_date", "subject_name"],
        "match_mode": "all",
        "priority": 10,
        "description": "样品名称 + 抽样日期 + 被抽样单位名称三者全等，认定为同一批产品的上下游记录。",
    },
    {
        "name": "同名同日匹配",
        "from_stage": C.STAGE_AQUACULTURE,
        "to_stage": C.STAGE_PROCESSING,
        "match_fields": ["sample_name", "sample_date"],
        "match_mode": "all",
        "priority": 20,
        "description": "样品名称 + 抽样日期全等，用于单位名称填写不一致的兜底。",
    },
    {
        "name": "批次号匹配",
        "from_stage": C.STAGE_PROCESSING,
        "to_stage": C.STAGE_STORAGE,
        "match_fields": ["batch_no"],
        "match_mode": "all",
        "priority": 10,
        "description": "批次号一致即视为同一批产品的加工与贮运记录。",
    },
    {
        "name": "同名同日同单位匹配",
        "from_stage": C.STAGE_STORAGE,
        "to_stage": C.STAGE_MARKET,
        "match_fields": ["sample_name", "sample_date", "subject_name"],
        "match_mode": "all",
        "priority": 10,
        "description": "样品名称 + 抽样日期 + 被抽样单位名称三者全等，认定为同一批产品的贮运与市场记录。",
    },
    {
        "name": "苗种到养殖批次关联",
        "from_stage": C.STAGE_SEEDLING,
        "to_stage": C.STAGE_AQUACULTURE,
        "match_fields": ["sample_name", "sample_date", "subject_name"],
        "match_mode": "all",
        "priority": 10,
        "description": "苗种投放与成鱼出塘记录之间的可选关联。",
    },
]


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def seed_default_rules() -> int:
    """播种默认关联规则（已存在则跳过）。"""
    added = 0
    with tx() as c:
        for rule in DEFAULT_RULES:
            exists = c.execute(
                "SELECT 1 FROM link_rules WHERE name = ?", (rule["name"],)
            ).fetchone()
            if exists:
                continue
            now = _now()
            cur = c.execute(
                """
                INSERT INTO link_rules
                    (name, from_stage, to_stage, match_fields, match_mode,
                     enabled, priority, description, created_at, updated_at)
                VALUES (?,?,?,?,?,1,?,?,?,?)
                """,
                (
                    rule["name"],
                    rule["from_stage"],
                    rule["to_stage"],
                    dumps(rule["match_fields"]),
                    rule["match_mode"],
                    rule["priority"],
                    rule["description"],
                    now,
                    now,
                ),
            )
            added += 1
    if added:
        logger.info("已播种默认关联规则 %d 条", added)
    return added


# ---------------------------------------------------------------- 规则 CRUD


def list_rules(c: sqlite3.Connection) -> List[Dict[str, Any]]:
    rows = fetch_all(
        c,
        """
        SELECT * FROM link_rules
        ORDER BY priority, id
        """,
    )
    for r in rows:
        r["match_fields"] = loads(r.get("match_fields"), []) or []
        r["from_stage_label"] = C.STAGE_MAP.get(r.get("from_stage", ""), {}).get("short", "")
        r["to_stage_label"] = C.STAGE_MAP.get(r.get("to_stage", ""), {}).get("short", "")
    return rows


def create_rule(payload: Dict[str, Any]) -> Dict[str, Any]:
    name = str(payload.get("name") or "").strip()
    if not name:
        raise ValueError("规则名称不能为空")
    from_stage = str(payload.get("from_stage") or "")
    to_stage = str(payload.get("to_stage") or "")
    if not C.is_valid_stage(from_stage) or not C.is_valid_stage(to_stage):
        raise ValueError("请选择有效的环节")
    fields = payload.get("match_fields") or []
    if not isinstance(fields, list) or not fields:
        raise ValueError("请至少选择一个匹配字段")
    mode = str(payload.get("match_mode") or "all")
    if mode not in ("all", "any"):
        raise ValueError("匹配方式必须是 all 或 any")
    now = _now()
    with tx() as c:
        cur = c.execute(
            """
            INSERT INTO link_rules
                (name, from_stage, to_stage, match_fields, match_mode,
                 enabled, priority, description, created_at, updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?)
            """,
            (
                name,
                from_stage,
                to_stage,
                dumps(fields),
                mode,
                1 if payload.get("enabled", True) else 0,
                int(payload.get("priority") or 0),
                str(payload.get("description") or ""),
                now,
                now,
            ),
        )
        row = fetch_one(c, "SELECT * FROM link_rules WHERE id = ?", (cur.lastrowid,))
    return row or {}


def update_rule(rule_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
    sets: List[str] = []
    params: List[Any] = []
    for key in ("name", "description"):
        if key in payload:
            sets.append(f"{key} = ?")
            params.append(str(payload[key] or ""))
    for key in ("from_stage", "to_stage"):
        if key in payload:
            if not C.is_valid_stage(str(payload[key])):
                raise ValueError("请选择有效的环节")
            sets.append(f"{key} = ?")
            params.append(str(payload[key]))
    if "match_fields" in payload:
        fields = payload["match_fields"]
        if not isinstance(fields, list) or not fields:
            raise ValueError("请至少选择一个匹配字段")
        sets.append("match_fields = ?")
        params.append(dumps(fields))
    if "match_mode" in payload:
        mode = str(payload["match_mode"])
        if mode not in ("all", "any"):
            raise ValueError("匹配方式必须是 all 或 any")
        sets.append("match_mode = ?")
        params.append(mode)
    if "enabled" in payload:
        sets.append("enabled = ?")
        params.append(1 if payload["enabled"] else 0)
    if "priority" in payload:
        sets.append("priority = ?")
        params.append(int(payload["priority"] or 0))
    if not sets:
        with tx() as c:
            return fetch_one(c, "SELECT * FROM link_rules WHERE id = ?", (rule_id,)) or {}
    sets.append("updated_at = ?")
    params.append(_now())
    params.append(rule_id)
    with tx() as c:
        c.execute(f"UPDATE link_rules SET {', '.join(sets)} WHERE id = ?", params)
        return fetch_one(c, "SELECT * FROM link_rules WHERE id = ?", (rule_id,)) or {}


def delete_rule(rule_id: int) -> None:
    with tx() as c:
        cur = c.execute("DELETE FROM link_rules WHERE id = ?", (rule_id,))
        if cur.rowcount == 0:
            raise ValueError("规则不存在")


# ---------------------------------------------------------------- 匹配


def _record_view(c: sqlite3.Connection, row: Dict[str, Any]) -> Dict[str, Any]:
    exceed = loads(row.get("exceed_items"), []) or []
    return {
        "id": row.get("id"),
        "record_no": row.get("record_no"),
        "stage": row.get("stage"),
        "stage_label": C.STAGE_MAP.get(row.get("stage", ""), {}).get("label", ""),
        "stage_short": C.STAGE_MAP.get(row.get("stage", ""), {}).get("short", ""),
        "sample_no": row.get("sample_no"),
        "sample_name": row.get("sample_name"),
        "sample_date": row.get("sample_date"),
        "subject_name": row.get("subject_name") or "",
        "species": row.get("species"),
        "batch_no": row.get("batch_no"),
        "judgement": row.get("judgement"),
        "risk_level": row.get("risk_level"),
        "exceed_items": exceed,
        "detector": row.get("detector"),
    }


def _field_value(row: Dict[str, Any], field: str) -> str:
    value = row.get(field)
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def _link_view(c: sqlite3.Connection, row: Dict[str, Any]) -> Dict[str, Any]:
    """把 ``trace_links`` 原始行转换为前端可直接使用的结构。"""
    if not row:
        return {}
    frow = fetch_one(
        c,
        "SELECT r.*, s.name AS subject_name FROM detection_records r"
        " LEFT JOIN subjects s ON s.id = r.subject_id WHERE r.id = ?",
        (row.get("from_record_id"),),
    )
    trow = fetch_one(
        c,
        "SELECT r.*, s.name AS subject_name FROM detection_records r"
        " LEFT JOIN subjects s ON s.id = r.subject_id WHERE r.id = ?",
        (row.get("to_record_id"),),
    )
    rule_name = ""
    if row.get("rule_id"):
        rrow = fetch_one(c, "SELECT name FROM link_rules WHERE id = ?", (row["rule_id"],))
        rule_name = (rrow or {}).get("name") or ""
    return {
        "id": row.get("id"),
        "status": row.get("status"),
        "rule_id": row.get("rule_id"),
        "rule_name": rule_name,
        "match_score": row.get("match_score"),
        "matched_fields": loads(row.get("matched_fields"), []) or [],
        "note": row.get("note") or "",
        "confirmed_by": row.get("confirmed_by") or "",
        "confirmed_at": row.get("confirmed_at") or "",
        "created_at": row.get("created_at"),
        "from": _record_view(c, frow) if frow else None,
        "to": _record_view(c, trow) if trow else None,
    }


def find_candidates(
    c: sqlite3.Connection,
    from_stage: str = "",
    to_stage: str = "",
    rule_id: Optional[int] = None,
    limit: int = 100,
) -> Dict[str, Any]:
    """按规则生成关联候选（不自动建立，等管理员确认）。"""
    rules = list_rules(c)
    if rule_id:
        rules = [r for r in rules if int(r["id"]) == int(rule_id)]
    else:
        rules = [r for r in rules if r.get("enabled")]

    candidates: List[Dict[str, Any]] = []
    seen_pairs: Set[Tuple[int, int]] = set()

    for rule in rules:
        f_stage = from_stage or rule["from_stage"]
        t_stage = to_stage or rule["to_stage"]
        if not C.is_valid_stage(f_stage) or not C.is_valid_stage(t_stage):
            continue

        from_rows = fetch_all(
            c,
            """
            SELECT r.*, s.name AS subject_name
            FROM detection_records r LEFT JOIN subjects s ON s.id = r.subject_id
            WHERE r.stage = ?
            """,
            (f_stage,),
        )
        to_rows = fetch_all(
            c,
            """
            SELECT r.*, s.name AS subject_name
            FROM detection_records r LEFT JOIN subjects s ON s.id = r.subject_id
            WHERE r.stage = ?
            """,
            (t_stage,),
        )
        if not from_rows or not to_rows:
            continue

        fields: List[str] = list(rule.get("match_fields") or [])
        mode = rule.get("match_mode", "all")

        # 先按第一个字段建索引，避免 O(n²) 全量比对
        index_key = fields[0] if fields else ""
        index: Dict[str, List[Dict[str, Any]]] = {}
        for row in to_rows:
            index.setdefault(_field_value(row, index_key), []).append(row)

        for frow in from_rows:
            key = _field_value(frow, index_key)
            if not key:
                continue
            for trow in index.get(key, []):
                hit_fields: List[str] = []
                for f in fields:
                    fv = _field_value(frow, f)
                    tv = _field_value(trow, f)
                    if fv and tv and fv == tv:
                        hit_fields.append(f)
                if not hit_fields:
                    continue
                matched = mode == "all" and len(hit_fields) == len(fields)
                score = len(hit_fields) / max(1, len(fields))
                if mode == "any":
                    matched = True
                if not matched:
                    continue

                pair = (int(frow["id"]), int(trow["id"]))
                if pair in seen_pairs:
                    continue
                seen_pairs.add(pair)

                existing = c.execute(
                    """
                    SELECT id, status FROM trace_links
                    WHERE from_record_id = ? AND to_record_id = ?
                    """,
                    pair,
                ).fetchone()

                candidates.append(
                    {
                        "from": _record_view(c, frow),
                        "to": _record_view(c, trow),
                        "rule_id": rule.get("id"),
                        "rule_name": rule.get("name"),
                        "match_fields": hit_fields,
                        "match_score": round(score, 3),
                        "existing_link_id": int(existing["id"]) if existing else None,
                        "existing_status": existing["status"] if existing else None,
                    }
                )

    candidates.sort(key=lambda x: (-x["match_score"], x["from"]["sample_date"] or ""))
    return {
        "items": candidates[:limit],
        "total": len(candidates),
        "rules": rules,
    }


# ---------------------------------------------------------------- 关联管理


def _log(
    c: sqlite3.Connection,
    action: str,
    link_id: Optional[int],
    from_record_id: Optional[int],
    to_record_id: Optional[int],
    from_stage: str,
    to_stage: str,
    operator: str,
    detail: str,
) -> None:
    c.execute(
        """
        INSERT INTO trace_logs
            (action, link_id, from_record_id, to_record_id, from_stage,
             to_stage, operator, detail, created_at)
        VALUES (?,?,?,?,?,?,?,?,?)
        """,
        (
            action,
            link_id,
            from_record_id,
            to_record_id,
            from_stage,
            to_stage,
            operator,
            detail,
            _now(),
        ),
    )


def create_link(
    c: sqlite3.Connection,
    from_record_id: int,
    to_record_id: int,
    operator: str,
    rule_id: Optional[int] = None,
    match_fields: Optional[List[str]] = None,
    match_score: float = 0.0,
    note: str = "",
    auto_confirm: bool = False,
) -> Dict[str, Any]:
    """建立一条关联（默认待确认）。"""
    frow = fetch_one(
        c,
        "SELECT r.*, s.name AS subject_name FROM detection_records r"
        " LEFT JOIN subjects s ON s.id = r.subject_id WHERE r.id = ?",
        (from_record_id,),
    )
    trow = fetch_one(
        c,
        "SELECT r.*, s.name AS subject_name FROM detection_records r"
        " LEFT JOIN subjects s ON s.id = r.subject_id WHERE r.id = ?",
        (to_record_id,),
    )
    if frow is None or trow is None:
        raise ValueError("检测数据不存在")
    if frow["stage"] == trow["stage"]:
        raise ValueError("不能关联同一环节的记录")

    exists = c.execute(
        "SELECT id, status FROM trace_links WHERE from_record_id = ? AND to_record_id = ?",
        (from_record_id, to_record_id),
    ).fetchone()
    if exists:
        raise ValueError("这两个记录之间已有关联")

    now = _now()
    status = "confirmed" if auto_confirm else "pending"
    cur = c.execute(
        """
        INSERT INTO trace_links
            (rule_id, from_record_id, to_record_id, status, match_score,
             matched_fields, note, confirmed_by, confirmed_at, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)
        """,
        (
            rule_id,
            from_record_id,
            to_record_id,
            status,
            float(match_score or 0),
            dumps(list(match_fields or [])),
            note,
            operator if auto_confirm else "",
            now if auto_confirm else None,
            now,
        ),
    )
    link_id = int(cur.lastrowid)
    _log(
        c,
        "confirm" if auto_confirm else "create",
        link_id,
        from_record_id,
        to_record_id,
        str(frow["stage"]),
        str(trow["stage"]),
        operator,
        f"建立关联：{frow['sample_name'] or frow['record_no']} → "
        f"{trow['sample_name'] or trow['record_no']}"
        + (f"（命中字段：{'、'.join(match_fields or [])}）" if match_fields else ""),
    )
    return _link_view(c, fetch_one(c, "SELECT * FROM trace_links WHERE id = ?", (link_id,)))


def confirm_link(c: sqlite3.Connection, link_id: int, operator: str) -> Dict[str, Any]:
    """确认关联（管理员操作）。"""
    row = fetch_one(c, "SELECT * FROM trace_links WHERE id = ?", (link_id,))
    if row is None:
        raise ValueError("关联不存在")
    now = _now()
    c.execute(
        """
        UPDATE trace_links
        SET status = 'confirmed', confirmed_by = ?, confirmed_at = ?
        WHERE id = ?
        """,
        (operator, now, link_id),
    )
    _log(
        c,
        "confirm",
        link_id,
        int(row["from_record_id"]),
        int(row["to_record_id"]),
        "",
        "",
        operator,
        "确认关联",
    )
    return _link_view(c, fetch_one(c, "SELECT * FROM trace_links WHERE id = ?", (link_id,)))


def reject_link(c: sqlite3.Connection, link_id: int, operator: str, note: str = "") -> None:
    """驳回关联（保留记录但不作数）。"""
    row = fetch_one(c, "SELECT * FROM trace_links WHERE id = ?", (link_id,))
    if row is None:
        raise ValueError("关联不存在")
    c.execute(
        "UPDATE trace_links SET status = 'rejected', confirmed_by = ?, confirmed_at = ? WHERE id = ?",
        (operator, _now(), link_id),
    )
    _log(
        c,
        "reject",
        link_id,
        int(row["from_record_id"]),
        int(row["to_record_id"]),
        "",
        "",
        operator,
        f"驳回关联{f'：{note}' if note else ''}",
    )


def unlink(c: sqlite3.Connection, link_id: int, operator: str, note: str = "") -> None:
    """解除关联（删除边并写日志）。"""
    row = fetch_one(c, "SELECT * FROM trace_links WHERE id = ?", (link_id,))
    if row is None:
        raise ValueError("关联不存在")
    frow = fetch_one(
        c, "SELECT stage, sample_name, record_no FROM detection_records WHERE id = ?",
        (row["from_record_id"],),
    )
    trow = fetch_one(
        c, "SELECT stage, sample_name, record_no FROM detection_records WHERE id = ?",
        (row["to_record_id"],),
    )
    c.execute("DELETE FROM trace_links WHERE id = ?", (link_id,))
    _log(
        c,
        "unlink",
        link_id,
        int(row["from_record_id"]),
        int(row["to_record_id"]),
        str(frow["stage"]) if frow else "",
        str(trow["stage"]) if trow else "",
        operator,
        f"解除关联{f'：{note}' if note else ''}"
        + (
            f"（{frow['sample_name'] or frow['record_no']} → "
            f"{trow['sample_name'] or trow['record_no']}）"
            if frow and trow
            else ""
        ),
    )


def list_links(
    c: sqlite3.Connection,
    status: str = "",
    stage: str = "",
    page: int = 1,
    page_size: int = 20,
) -> Dict[str, Any]:
    """关联列表（含两端记录视图）。"""
    where: List[str] = ["1=1"]
    params: List[Any] = []
    if status:
        where.append("l.status = ?")
        params.append(status)
    if stage:
        where.append("(fr.stage = ? OR tr.stage = ?)")
        params.extend([stage, stage])
    where_sql = " AND ".join(where)

    total = c.execute(
        f"SELECT COUNT(*) FROM trace_links l"
        f" JOIN detection_records fr ON fr.id = l.from_record_id"
        f" JOIN detection_records tr ON tr.id = l.to_record_id"
        f" WHERE {where_sql}",
        params,
    ).fetchone()[0]
    offset = max(0, (page - 1) * page_size)
    rows = fetch_all(
        c,
        f"""
        SELECT l.*, ru.name AS rule_name
        FROM trace_links l
        JOIN detection_records fr ON fr.id = l.from_record_id
        JOIN detection_records tr ON tr.id = l.to_record_id
        LEFT JOIN link_rules ru ON ru.id = l.rule_id
        WHERE {where_sql}
        ORDER BY l.created_at DESC
        LIMIT ? OFFSET ?
        """,
        [*params, page_size, offset],
    )
    items = [_link_view(c, r) for r in rows]
    return {"items": items, "total": total, "page": page, "page_size": page_size}


def list_logs(
    c: sqlite3.Connection, page: int = 1, page_size: int = 30
) -> Dict[str, Any]:
    """关联操作日志。"""
    total = c.execute("SELECT COUNT(*) FROM trace_logs").fetchone()[0]
    offset = max(0, (page - 1) * page_size)
    rows = fetch_all(
        c,
        """
        SELECT * FROM trace_logs
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?
        """,
        (page_size, offset),
    )
    for r in rows:
        r["action_label"] = C.LINK_ACTIONS.get(r.get("action", ""), r.get("action"))
        r["from_stage_label"] = C.STAGE_MAP.get(r.get("from_stage", ""), {}).get("short", "")
        r["to_stage_label"] = C.STAGE_MAP.get(r.get("to_stage", ""), {}).get("short", "")
    return {"items": rows, "total": total, "page": page, "page_size": page_size}


# ---------------------------------------------------------------- 逆向追踪


def trace_path(c: sqlite3.Connection, record_id: int) -> Dict[str, Any]:
    """从某条记录逆向追溯到苗种端（也可正向查下游）。

    沿已确认（``confirmed``）的 ``trace_links`` 递归遍历，
    路径上标注每个环节的检测结果。
    """
    start = fetch_one(
        c,
        """
        SELECT r.*, s.name AS subject_name
        FROM detection_records r LEFT JOIN subjects s ON s.id = r.subject_id
        WHERE r.id = ?
        """,
        (record_id,),
    )
    if start is None:
        raise ValueError("检测数据不存在")

    def neighbours(rid: int, direction: str) -> List[Dict[str, Any]]:
        if direction == "up":
            sql = """
                SELECT l.id AS link_id, l.status, l.matched_fields, l.rule_id,
                       l.from_record_id AS other_id, r.*,
                       s.name AS subject_name
                FROM trace_links l
                JOIN detection_records r ON r.id = l.from_record_id
                LEFT JOIN subjects s ON s.id = r.subject_id
                WHERE l.to_record_id = ? AND l.status = 'confirmed'
            """
        else:
            sql = """
                SELECT l.id AS link_id, l.status, l.matched_fields, l.rule_id,
                       l.to_record_id AS other_id, r.*,
                       s.name AS subject_name
                FROM trace_links l
                JOIN detection_records r ON r.id = l.to_record_id
                LEFT JOIN subjects s ON s.id = r.subject_id
                WHERE l.from_record_id = ? AND l.status = 'confirmed'
            """
        return fetch_all(c, sql, (rid,))

    def walk(rid: int, direction: str, visited: Set[int], depth: int = 0) -> List[Dict[str, Any]]:
        if depth > 8:
            return []
        out: List[Dict[str, Any]] = []
        for row in neighbours(rid, direction):
            other_id = int(row["other_id"])
            if other_id in visited:
                continue
            visited.add(other_id)
            node = _record_view(c, row)
            node["link_id"] = row.get("link_id")
            node["matched_fields"] = loads(row.get("matched_fields"), []) or []
            node["depth"] = depth
            out.append(node)
            out.extend(walk(other_id, direction, visited, depth + 1))
        return out

    upstream = walk(record_id, "up", {record_id})
    downstream = walk(record_id, "down", {record_id})

    # 组装链路：苗种 → … → 市场
    # 注意：start 是原始行，必须和邻居一样先过 _record_view，
    # 否则 exceed_items 仍是数据库里的 JSON 字符串，前端 .map 会炸。
    start_view = _record_view(c, start)
    by_stage: Dict[str, Dict[str, Any]] = {}
    for node in upstream + [start_view] + downstream:
        stage = str(node.get("stage") or "")
        if stage and stage not in by_stage:
            by_stage[stage] = node

    chain: List[Dict[str, Any]] = []
    for stage in C.STAGE_ORDER:
        node = by_stage.get(stage)
        if node:
            chain.append(node)

    # 链路风险汇总
    risk_counts: Dict[str, int] = {}
    for node in chain:
        lvl = str(node.get("risk_level") or "normal")
        risk_counts[lvl] = risk_counts.get(lvl, 0) + 1
    worst = "normal"
    for lvl in ("severe", "warn", "watch", "normal"):
        if risk_counts.get(lvl):
            worst = lvl
            break

    # 上游合格、下游不合格 = 残留扩散
    spread = False
    for i in range(len(chain) - 1):
        if chain[i].get("judgement") == "合格" and chain[i + 1].get("judgement") == "不合格":
            spread = True
            break

    return {
        "start": start_view,
        "chain": chain,
        "upstream": upstream,
        "downstream": downstream,
        "summary": {
            "link_count": len(chain) - 1 if chain else 0,
            "stage_count": len(chain),
            "complete": len(chain) == len(C.STAGE_ORDER),
            "missing_stages": [s for s in C.STAGE_ORDER if s not in by_stage],
            "worst_risk": worst,
            "risk_counts": risk_counts,
            "residue_spread": spread,
            "failed_stages": [
                C.STAGE_MAP[n["stage"]]["short"]
                for n in chain
                if n.get("judgement") == "不合格"
            ],
        },
    }

"""SQLite 数据访问层。

为什么用 SQLite
--------------
产品要在一个进程里同时跑「五环节宽表 + 药品字典 + 主体档案 + 关联规则 +
关联日志」，并支持跨表聚合统计（合格率、检出率、链路追踪）。
用标准库自带的 SQLite 可以在**零额外依赖**的前提下拿到真正的关系查询能力，
比把一切塞进 JSON 文件更稳、更快，也让「逆向追踪」这种多跳递归查询变成一条 SQL。

约定
----
- 库文件落在 ``storage/clar.db``（打包后是 ``%LOCALAPPDATA%\\ChengYuan\\storage\\clar.db``）；
- 每次调用打开一个连接（``check_same_thread=False`` + WAL），用完即关；
- 写入统一走 :func:`tx`，保证多语句事务原子性；
- 表结构变更用 ``PRAGMA user_version`` 做版本号，逐版本升级，不丢数据。
"""
from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Dict, Iterable, Iterator, List, Optional, Sequence

from app.core.config import settings
from app.core.logger import get_logger

logger = get_logger(__name__)

_DB_PATH: Path = settings.storage_dir / "clar.db"
_INIT_LOCK = threading.RLock()
_INITIALISED = False


# ---------------------------------------------------------------- 基础连接


def _connect() -> sqlite3.Connection:
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(_DB_PATH), check_same_thread=False, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn


@contextmanager
def conn() -> Iterator[sqlite3.Connection]:
    """打开一个连接；退出时自动关闭。"""
    c = _connect()
    try:
        yield c
    finally:
        c.close()


@contextmanager
def tx() -> Iterator[sqlite3.Connection]:
    """事务上下文：正常提交，异常回滚。"""
    c = _connect()
    try:
        yield c
        c.commit()
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()


# ---------------------------------------------------------------- 行辅助


def row_to_dict(row: Optional[sqlite3.Row]) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    return {k: row[k] for k in row.keys()}


def rows_to_dicts(rows: Iterable[sqlite3.Row]) -> List[Dict[str, Any]]:
    return [{k: r[k] for k in r.keys()} for r in rows]


def loads(value: Any, fallback: Any = None) -> Any:
    """安全解析 JSON 字段。"""
    if value in (None, ""):
        return fallback
    if isinstance(value, (list, dict)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return fallback


def dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


# ---------------------------------------------------------------- 表结构

_SCHEMA_V1 = """
-- 药品字典表：驱动检测数据宽表的列，支持后续动态扩展药物项目
CREATE TABLE IF NOT EXISTS drug_items (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    code            TEXT    NOT NULL UNIQUE,      -- 参数编码（英文唯一键）
    name            TEXT    NOT NULL,             -- 参数名称（中文）
    aliases         TEXT    NOT NULL DEFAULT '',  -- 别名，逗号分隔，导入时模糊匹配
    category        TEXT    NOT NULL DEFAULT '常规用药',  -- 禁用药物/限用药物/常规用药
    unit            TEXT    NOT NULL DEFAULT 'μg/kg',
    limit_value     REAL,                        -- 限量值；禁用药为 NULL
    limit_basis     TEXT    NOT NULL DEFAULT '',  -- 限量依据（如 GB 31650-2019）
    is_forbidden    INTEGER NOT NULL DEFAULT 0,   -- 1=禁用药（不得检出）
    detection_method TEXT   NOT NULL DEFAULT '',  -- 检测方法
    sort_order      INTEGER NOT NULL DEFAULT 0,
    enabled         INTEGER NOT NULL DEFAULT 1,
    created_at      TEXT    NOT NULL,
    updated_at      TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_drug_enabled ON drug_items(enabled, sort_order);

-- 主体信息表：被抽样单位 / 生产流通链条上的主体
CREATE TABLE IF NOT EXISTS subjects (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    subject_type  TEXT NOT NULL DEFAULT '',  -- 苗种供应商/养殖户/加工企业/仓储物流/批发商/零售商
    credit_code   TEXT NOT NULL DEFAULT '',
    region        TEXT NOT NULL DEFAULT '',  -- 行政区划
    address       TEXT NOT NULL DEFAULT '',
    contact       TEXT NOT NULL DEFAULT '',
    phone         TEXT NOT NULL DEFAULT '',
    chain_name    TEXT NOT NULL DEFAULT '',  -- 所属流通链条
    chain_role    TEXT NOT NULL DEFAULT '',  -- 在链条中的角色
    remark        TEXT NOT NULL DEFAULT '',
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subject_chain ON subjects(chain_name);

-- 检测数据宽表：五环节共用一张宽表，drug_results 以 JSON 承载动态药物列
CREATE TABLE IF NOT EXISTS detection_records (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    record_no     TEXT NOT NULL UNIQUE,        -- 检测编号
    stage         TEXT NOT NULL,               -- seedling/aquaculture/processing/storage/market
    sample_no     TEXT NOT NULL DEFAULT '',    -- 样品编号
    sample_name   TEXT NOT NULL DEFAULT '',    -- 样品名称
    sample_date   TEXT NOT NULL DEFAULT '',    -- 抽样日期 YYYY-MM-DD
    subject_id    INTEGER,                     -- 被抽样单位 -> subjects.id
    species       TEXT NOT NULL DEFAULT '',    -- 品种
    origin        TEXT NOT NULL DEFAULT '',    -- 产地
    batch_no      TEXT NOT NULL DEFAULT '',    -- 批次号
    quantity      REAL,                        -- 数量
    quantity_unit TEXT NOT NULL DEFAULT '',    -- 数量单位
    drug_results  TEXT NOT NULL DEFAULT '{}',  -- JSON: {drug_code: {value, nd}}
    judgement     TEXT NOT NULL DEFAULT '未判定',  -- 合格/不合格/未判定
    risk_level    TEXT NOT NULL DEFAULT 'normal',  -- normal/watch/warn/severe
    exceed_items  TEXT NOT NULL DEFAULT '[]',  -- JSON: 超标参数明细
    report_no     TEXT NOT NULL DEFAULT '',
    detector      TEXT NOT NULL DEFAULT '',    -- 检测机构
    remark        TEXT NOT NULL DEFAULT '',
    created_by    TEXT NOT NULL DEFAULT '',
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,

    -- 环节特有字段（各环节导入模板独有的业务列）
    seedling_source    TEXT NOT NULL DEFAULT '',
    specification      TEXT NOT NULL DEFAULT '',
    fry_batch          TEXT NOT NULL DEFAULT '',
    farm_area          TEXT NOT NULL DEFAULT '',
    culture_mode       TEXT NOT NULL DEFAULT '',
    feed_brand         TEXT NOT NULL DEFAULT '',
    culture_start_date TEXT NOT NULL DEFAULT '',
    process_mode       TEXT NOT NULL DEFAULT '',
    process_date       TEXT NOT NULL DEFAULT '',
    storage_mode       TEXT NOT NULL DEFAULT '',
    depart_date        TEXT NOT NULL DEFAULT '',
    arrive_date        TEXT NOT NULL DEFAULT '',
    duration_hours     TEXT NOT NULL DEFAULT '',
    temp_c             TEXT NOT NULL DEFAULT '',
    sale_form          TEXT NOT NULL DEFAULT '',
    channel            TEXT NOT NULL DEFAULT '',
    market_name        TEXT NOT NULL DEFAULT '',
    stall              TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_det_stage   ON detection_records(stage);
CREATE INDEX IF NOT EXISTS idx_det_date    ON detection_records(sample_date);
CREATE INDEX IF NOT EXISTS idx_det_subject ON detection_records(subject_id);
CREATE INDEX IF NOT EXISTS idx_det_batch   ON detection_records(batch_no);

-- 关联规则配置：定义「谁跟谁、凭什么字段相等」才能串成一条链
CREATE TABLE IF NOT EXISTS link_rules (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    from_stage    TEXT NOT NULL,
    to_stage      TEXT NOT NULL,
    match_fields  TEXT NOT NULL DEFAULT '[]',   -- JSON 数组：参与匹配的字段
    match_mode    TEXT NOT NULL DEFAULT 'all',   -- all=全部字段相等 / any=任一字段相等
    enabled       INTEGER NOT NULL DEFAULT 1,
    priority      INTEGER NOT NULL DEFAULT 0,
    description   TEXT NOT NULL DEFAULT '',
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

-- 关联记录：「检测数据 — 主体信息 — 生产流通路径」的数据链
CREATE TABLE IF NOT EXISTS trace_links (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    rule_id        INTEGER,
    from_record_id INTEGER NOT NULL,            -- 上游（更靠近苗种）
    to_record_id   INTEGER NOT NULL,            -- 下游（更靠近市场）
    status         TEXT NOT NULL DEFAULT 'pending',  -- pending/confirmed/rejected
    match_score    REAL NOT NULL DEFAULT 0,
    matched_fields TEXT NOT NULL DEFAULT '[]',  -- JSON: 实际命中的字段
    note           TEXT NOT NULL DEFAULT '',
    confirmed_by   TEXT NOT NULL DEFAULT '',
    confirmed_at   TEXT,
    created_at     TEXT NOT NULL,
    FOREIGN KEY (from_record_id) REFERENCES detection_records(id) ON DELETE CASCADE,
    FOREIGN KEY (to_record_id)   REFERENCES detection_records(id) ON DELETE CASCADE,
    FOREIGN KEY (rule_id)        REFERENCES link_rules(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_link_from ON trace_links(from_record_id);
CREATE INDEX IF NOT EXISTS idx_link_to   ON trace_links(to_record_id);
CREATE INDEX IF NOT EXISTS idx_link_status ON trace_links(status);

-- 关联操作日志：建立 / 确认 / 驳回 / 解除关联都留痕
CREATE TABLE IF NOT EXISTS trace_logs (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    action         TEXT NOT NULL,               -- create/confirm/reject/unlink/auto_match
    link_id        INTEGER,
    from_record_id INTEGER,
    to_record_id   INTEGER,
    from_stage     TEXT NOT NULL DEFAULT '',
    to_stage       TEXT NOT NULL DEFAULT '',
    operator       TEXT NOT NULL DEFAULT '',
    detail         TEXT NOT NULL DEFAULT '',
    created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_log_time ON trace_logs(created_at DESC);
"""

# 后续版本的结构升级脚本（按 user_version 顺序追加）
_SCHEMA_V2 = """
-- 预警工单：系统根据超标/禁用药检出自动生成，管理员可处置
CREATE TABLE IF NOT EXISTS alerts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id     INTEGER NOT NULL,
    level         TEXT NOT NULL,             -- severe/warn/watch
    alert_type    TEXT NOT NULL,             -- forbidden/exceed/near_limit/trace_spread
    title         TEXT NOT NULL,
    detail        TEXT NOT NULL DEFAULT '',
    drug_code     TEXT NOT NULL DEFAULT '',
    stage         TEXT NOT NULL DEFAULT '',
    subject_id    INTEGER,
    status        TEXT NOT NULL DEFAULT 'open',  -- open/handled/ignored
    handler       TEXT NOT NULL DEFAULT '',
    handled_at    TEXT,
    handle_note   TEXT NOT NULL DEFAULT '',
    created_at    TEXT NOT NULL,
    FOREIGN KEY (record_id)  REFERENCES detection_records(id) ON DELETE CASCADE,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_alert_status ON alerts(status, level);
CREATE INDEX IF NOT EXISTS idx_alert_record ON alerts(record_id);
"""


def _apply_schema(c: sqlite3.Connection) -> None:
    version = int(c.execute("PRAGMA user_version").fetchone()[0])
    if version < 1:
        c.executescript(_SCHEMA_V1)
        c.execute("PRAGMA user_version=1")
    if version < 2:
        c.executescript(_SCHEMA_V2)
        c.execute("PRAGMA user_version=2")
    c.commit()


def init_db() -> None:
    """初始化数据库（幂等）。应用启动时调用一次。"""
    global _INITIALISED
    with _INIT_LOCK:
        if _INITIALISED:
            return
        with conn() as c:
            _apply_schema(c)
        _INITIALISED = True
        logger.info("数据库已就绪：%s", _DB_PATH)


def db_path() -> Path:
    return _DB_PATH


# ---------------------------------------------------------------- 查询辅助


def scalar(c: sqlite3.Connection, sql: str, params: Sequence[Any] = ()) -> Any:
    row = c.execute(sql, params).fetchone()
    if row is None:
        return None
    return row[0]


def fetch_all(
    c: sqlite3.Connection, sql: str, params: Sequence[Any] = ()
) -> List[Dict[str, Any]]:
    return rows_to_dicts(c.execute(sql, params).fetchall())


def fetch_one(
    c: sqlite3.Connection, sql: str, params: Sequence[Any] = ()
) -> Optional[Dict[str, Any]]:
    return row_to_dict(c.execute(sql, params).fetchone())

"""统一日志。

同时输出到：
    1. stdout —— 供 `start.ps1` / uvicorn 终端查看；
    2. ``storage/server.log`` —— 持久化文件日志，滚动切分，
       长期运行后仍可回溯「谁在什么时候动过哪条链」。
"""
from __future__ import annotations

import logging
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path

_configured = False

# 单文件 2MB，保留 5 份历史
_MAX_BYTES = 2 * 1024 * 1024
_BACKUP_COUNT = 5


def setup_logging(level: int = logging.INFO) -> None:
    global _configured
    if _configured:
        return

    fmt = logging.Formatter(
        fmt="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
        datefmt="%H:%M:%S",
    )

    root = logging.getLogger()
    root.setLevel(level)

    stream = logging.StreamHandler(sys.stdout)
    stream.setFormatter(fmt)
    root.addHandler(stream)

    # 文件日志：写不动就降级为纯 stdout，不能因为日志失败拖垮服务
    try:
        from app.core.config import settings

        log_path = settings.storage_dir / "server.log"
        log_path.parent.mkdir(parents=True, exist_ok=True)
        _normalize_existing_log(log_path)
        file_handler = RotatingFileHandler(
            log_path,
            maxBytes=_MAX_BYTES,
            backupCount=_BACKUP_COUNT,
            encoding="utf-8",
            errors="replace",
        )
        file_handler.setFormatter(fmt)
        root.addHandler(file_handler)
    except Exception:  # noqa: BLE001
        pass

    _configured = True


def _normalize_existing_log(log_path: Path) -> None:
    """把历史遗留的 UTF-16 日志转成 UTF-8。

    早期版本用 PowerShell 的 ``Tee-Object`` 落盘，产出的是 UTF-16LE + BOM。
    若直接以 UTF-8 追加写入，会得到一份混合编码、无法正常阅读的日志。
    这里在首次接管时做一次性归一，后续追加即为纯 UTF-8。
    """
    try:
        raw = log_path.read_bytes()
    except OSError:
        return
    if not raw:
        return
    # 已是纯 UTF-8（含无 BOM 的情况）则无需处理
    if not raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return
    try:
        text = raw.decode("utf-16")
    except UnicodeDecodeError:
        return
    log_path.write_text(text, encoding="utf-8")


def get_logger(name: str) -> logging.Logger:
    setup_logging()
    return logging.getLogger(name)

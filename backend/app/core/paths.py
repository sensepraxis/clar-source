"""安装 / 资源 / 数据目录解析。

开发态
------
- 资源与数据都在 ``backend/``

打包态（PyInstaller 冻结）
--------------------------
- 程序：安装目录下的 ``ChengYuan.exe``
    - 只读资源：``sys._MEIPASS``（内嵌）或安装目录
    - 可写数据：``%LOCALAPPDATA%\\ChengYuan``（可用环境变量 ``CHENGYUAN_DATA`` 覆盖）
      药品字典、检测数据、关联规则、日志都落这里，**不进安装包**。
"""
from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Optional


def is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False) and hasattr(sys, "executable"))


def install_dir() -> Path:
    """可执行文件所在目录（开发态 = backend/）。"""
    if is_frozen():
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[2]


def resource_dir() -> Path:
    """只读资源根（配置默认值、内嵌 www 等）。"""
    if is_frozen():
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            return Path(str(meipass)).resolve()
        return install_dir()
    return install_dir()


def data_dir() -> Path:
    """可写数据根（.env / storage）。"""
    override = (os.environ.get("CHENGYUAN_DATA") or "").strip()
    if override:
        return Path(override).expanduser().resolve()
    if is_frozen():
        local = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
        if local:
            return (Path(local) / "ChengYuan").resolve()
        return (install_dir() / "data").resolve()
    return install_dir().resolve()


def web_dir() -> Optional[Path]:
    """前端静态站点目录（含 index.html）；没有则返回 None（纯 API 模式）。"""
    candidates = [
        install_dir() / "www",
        resource_dir() / "www",
    ]
    if not is_frozen():
        repo_dist = install_dir().parent / "frontend" / "dist"
        candidates = [install_dir() / "www", repo_dist, *candidates]
    seen: set[Path] = set()
    for raw in candidates:
        try:
            path = raw.resolve()
        except OSError:
            continue
        if path in seen:
            continue
        seen.add(path)
        if (path / "index.html").is_file():
            return path
    return None


def ensure_data_dirs() -> Path:
    """创建数据目录骨架（不含任何客户数据内容）。"""
    root = data_dir()
    storage = root / "storage"
    for sub in (
        storage,
        storage / "results",
        storage / "uploads",
        storage / "master_data",
    ):
        sub.mkdir(parents=True, exist_ok=True)
    return root

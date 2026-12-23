"""应用配置。

业务默认值一律写在 ``config.defaults.env``，
本地覆盖写在数据目录 ``.env``（打包后在 ``%LOCALAPPDATA%\\ChengYuan\\.env``）。
本文件只声明字段结构，不在源代码里写口令等业务默认值。
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated, Any, List, Tuple

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from app.core.paths import data_dir, resource_dir

# 逗号分隔列表：关闭 pydantic-settings 的 JSON 自动解码，改由校验器解析
CsvList = Annotated[List[str], NoDecode]

_RESOURCE = resource_dir()
_DATA = data_dir()


def _env_files() -> Tuple[str, ...]:
    """默认配置（只读资源）→ 用户覆盖（数据目录）→ 开发态 backend/.env。"""
    files: list[str] = []
    for candidate in (
        _RESOURCE / "config.defaults.env",
        _DATA / "config.defaults.env",
        _DATA / ".env",
        _RESOURCE / ".env",
    ):
        if candidate.is_file():
            files.append(str(candidate))
    # 去重且保序
    seen: set[str] = set()
    out: list[str] = []
    for f in files:
        if f not in seen:
            seen.add(f)
            out.append(f)
    return tuple(out)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_env_files() or None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = ""
    api_prefix: str = "/api"

    # 存储 —— 打包后落在数据目录，与安装目录分离
    storage_dir: Path = _DATA / "storage"
    upload_dir: Path = _DATA / "storage" / "uploads"
    result_dir: Path = _DATA / "storage" / "results"

    # 上传体量上限（字节）—— 默认值见 config.defaults.env
    max_upload_bytes: int = 0

    cors_origins: CsvList = []

    # 登录认证 —— 仅首次播种管理员；账号落在 storage/users.json
    auth_username: str = ""
    auth_password: str = ""
    auth_token_ttl: int = 0

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_csv(cls, v: Any) -> Any:
        """解析逗号分隔（或 JSON 数组）环境变量。"""
        if isinstance(v, str):
            v = v.strip()
            if not v:
                return []
            if v.startswith("["):
                try:
                    return json.loads(v)
                except json.JSONDecodeError:
                    pass
            return [x.strip() for x in v.split(",") if x.strip()]
        return v


# 兼容旧引用：BASE_DIR ≈ 资源/安装根（开发态即 backend/）
BASE_DIR = _RESOURCE

settings = Settings()

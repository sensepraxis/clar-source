"""账号存储 —— 本地 JSON 文件 + PBKDF2 密码哈希。

文件位置：``backend/storage/users.json``（打包后落在数据目录）。

结构::

    {
      "users": [
        {
          "username": "admin",
          "display_name": "系统管理员",
          "role": "admin",          # admin=可管理账号 / operator=普通操作员
          "enabled": true,
          "password_hash": "…",     # PBKDF2-HMAC-SHA256，base64
          "salt": "…",              # 每个账号独立随机盐，base64
          "iterations": 200000,
          "created_at": "2026-12-22T08:00:00",
          "last_login_at": null,
          "builtin": true           # 内置账号：不允许删除
        }
      ]
    }

安全约定
--------
- 密码**永不**明文落盘、也永不出现在接口返回里；
- 口令比对用 ``hmac.compare_digest``（常量时间），避免计时侧信道；
- 首次启动时把环境变量里的默认管理员（AUTH_USERNAME / AUTH_PASSWORD）播种进去，
  之后即使改了 ``.env`` 也不会覆盖已有账号（以文件为准）。
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.core.config import settings
from app.core.logger import get_logger

logger = get_logger(__name__)

_LOCK = threading.RLock()
_FILE: Path = settings.storage_dir / "users.json"

# 角色
ROLE_ADMIN = "admin"
ROLE_OPERATOR = "operator"
ROLES = (ROLE_ADMIN, ROLE_OPERATOR)

ROLE_LABELS = {
    ROLE_ADMIN: "管理员",
    ROLE_OPERATOR: "操作员",
}

# PBKDF2 迭代次数
_ITERATIONS = 200_000

# 用户名规则：字母 / 数字 / 下划线 / 连字符，3~32 位
_USERNAME_RE = re.compile(r"^[A-Za-z0-9_-]{3,32}$")

# 密码最短长度
MIN_PASSWORD_LENGTH = 6


class UserError(Exception):
    """账号操作失败（用户名重复、口令不合规等）。"""


# ---------------------------------------------------------------- 密码哈希


def _b64e(raw: bytes) -> str:
    return base64.b64encode(raw).decode()


def _b64d(text: str) -> bytes:
    return base64.b64decode(text.encode())


def hash_password(password: str, salt: Optional[bytes] = None) -> Dict[str, Any]:
    """生成密码哈希材料。"""
    if salt is None:
        salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, _ITERATIONS, dklen=32
    )
    return {
        "password_hash": _b64e(digest),
        "salt": _b64e(salt),
        "iterations": _ITERATIONS,
    }


def verify_password(password: str, user: Dict[str, Any]) -> bool:
    """校验口令是否匹配（常量时间比较）。"""
    try:
        salt = _b64d(user["salt"])
        iterations = int(user.get("iterations") or _ITERATIONS)
        expected = _b64d(user["password_hash"])
    except Exception:  # noqa: BLE001
        return False
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, iterations, dklen=32
    )
    return hmac.compare_digest(digest, expected)


# ---------------------------------------------------------------- 文件读写


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _read_raw() -> Dict[str, Any]:
    if not _FILE.exists():
        return {"users": []}
    try:
        data = json.loads(_FILE.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        logger.warning("账号文件读取失败，按空处理: %s", exc)
        return {"users": []}
    if not isinstance(data, dict):
        return {"users": []}
    data.setdefault("users", [])
    if not isinstance(data["users"], list):
        data["users"] = []
    return data


def _write_raw(data: Dict[str, Any]) -> None:
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    # 原子写：先写临时文件再替换，避免写一半崩溃导致文件损坏
    tmp = _FILE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, _FILE)
    try:
        os.chmod(_FILE, 0o600)  # 仅当前用户可读写（Windows 上是尽力而为）
    except OSError:
        pass


def _seed_if_needed() -> None:
    """首次使用时把环境变量里的默认管理员播种进账号文件。"""
    with _LOCK:
        data = _read_raw()
        if data["users"]:
            return
        username = str(settings.auth_username or "").strip()
        password = str(settings.auth_password or "")
        if not username or not password:
            logger.warning("未配置 AUTH_USERNAME / AUTH_PASSWORD，跳过管理员账号播种")
            return
        if not _USERNAME_RE.match(username):
            logger.warning("AUTH_USERNAME 格式非法，跳过管理员账号播种：%s", username)
            return
        material = hash_password(password)
        data["users"].append(
            {
                "username": username,
                "display_name": "系统管理员",
                "role": ROLE_ADMIN,
                "enabled": True,
                **material,
                "created_at": _now(),
                "last_login_at": None,
                "builtin": True,
            }
        )
        _write_raw(data)
        logger.info("已初始化内置管理员账号：%s", username)


# ---------------------------------------------------------------- 对外接口


def _public(user: Dict[str, Any]) -> Dict[str, Any]:
    """去掉敏感字段后的用户视图。"""
    return {
        "username": user.get("username", ""),
        "display_name": user.get("display_name", "") or user.get("username", ""),
        "role": user.get("role", ROLE_OPERATOR),
        "role_label": ROLE_LABELS.get(user.get("role", ROLE_OPERATOR), "操作员"),
        "enabled": bool(user.get("enabled", True)),
        "builtin": bool(user.get("builtin", False)),
        "created_at": user.get("created_at"),
        "last_login_at": user.get("last_login_at"),
    }


def list_users() -> List[Dict[str, Any]]:
    """列出全部账号（不含任何密码材料）。"""
    _seed_if_needed()
    with _LOCK:
        users = _read_raw()["users"]
    return [_public(u) for u in sorted(users, key=lambda x: str(x.get("username", "")))]


def get_user(username: str) -> Optional[Dict[str, Any]]:
    """取单个账号的完整记录（含密码材料，仅内部使用）。"""
    _seed_if_needed()
    with _LOCK:
        for user in _read_raw()["users"]:
            if user.get("username") == username:
                return dict(user)
    return None


def get_public_user(username: str) -> Optional[Dict[str, Any]]:
    user = get_user(username)
    return _public(user) if user else None


def authenticate(username: str, password: str) -> Optional[Dict[str, Any]]:
    """校验账号口令。成功返回用户公开信息（含角色），失败返回 None。"""
    user = get_user(username.strip())
    if user is None:
        # 即使用户不存在也做一次哈希运算，避免通过响应时间枚举用户名
        hash_password(password or "")
        return None
    if not verify_password(password or "", user):
        return None
    if not user.get("enabled", True):
        return None
    _touch_login(username)
    return _public(user)


def _touch_login(username: str) -> None:
    """记录最后登录时间。"""
    with _LOCK:
        data = _read_raw()
        for user in data["users"]:
            if user.get("username") == username:
                user["last_login_at"] = _now()
                break
        _write_raw(data)


def create_user(
    username: str,
    password: str,
    display_name: str = "",
    role: str = ROLE_OPERATOR,
    enabled: bool = True,
) -> Dict[str, Any]:
    """新建账号。"""
    username = (username or "").strip()
    if not _USERNAME_RE.match(username):
        raise UserError("用户名只能包含字母、数字、下划线或连字符，长度 3~32 位")
    if not password or len(password) < MIN_PASSWORD_LENGTH:
        raise UserError(f"密码至少 {MIN_PASSWORD_LENGTH} 位")
    if role not in ROLES:
        raise UserError(f"角色必须是 {' / '.join(ROLES)} 之一")

    with _LOCK:
        _seed_if_needed()
        data = _read_raw()
        if any(u.get("username") == username for u in data["users"]):
            raise UserError(f"账号「{username}」已存在")
        data["users"].append(
            {
                "username": username,
                "display_name": (display_name or "").strip() or username,
                "role": role,
                "enabled": bool(enabled),
                **hash_password(password),
                "created_at": _now(),
                "last_login_at": None,
                "builtin": False,
            }
        )
        _write_raw(data)
    logger.info("已创建账号：%s（角色 %s）", username, role)
    return _public(get_user(username) or {})


def update_user(
    username: str,
    display_name: Optional[str] = None,
    role: Optional[str] = None,
    enabled: Optional[bool] = None,
) -> Dict[str, Any]:
    """修改账号资料（显示名 / 角色 / 启用状态）。"""
    with _LOCK:
        _seed_if_needed()
        data = _read_raw()
        target = None
        for user in data["users"]:
            if user.get("username") == username:
                target = user
                break
        if target is None:
            raise UserError(f"账号「{username}」不存在")

        if role is not None:
            if role not in ROLES:
                raise UserError(f"角色必须是 {' / '.join(ROLES)} 之一")
            if target.get("builtin") and role != ROLE_ADMIN:
                raise UserError("内置管理员账号必须保留管理员角色")
            target["role"] = role
        if display_name is not None:
            target["display_name"] = display_name.strip() or username
        if enabled is not None:
            if target.get("builtin") and not enabled:
                raise UserError("内置管理员账号不能被禁用")
            target["enabled"] = bool(enabled)

        was_enabled_admin = (
            target.get("role") == ROLE_ADMIN and bool(target.get("enabled", True))
        )
        will_be_enabled_admin = (
            target.get("role") == ROLE_ADMIN and bool(target.get("enabled", True))
        )
        if was_enabled_admin and not will_be_enabled_admin and admin_count() <= 1:
            raise UserError("系统至少需要保留一个启用中的管理员账号")

        _write_raw(data)
    return _public(target)


def set_password(username: str, password: str) -> Dict[str, Any]:
    """重置账号口令。"""
    if not password or len(password) < MIN_PASSWORD_LENGTH:
        raise UserError(f"密码至少 {MIN_PASSWORD_LENGTH} 位")
    with _LOCK:
        _seed_if_needed()
        data = _read_raw()
        target = None
        for user in data["users"]:
            if user.get("username") == username:
                target = user
                break
        if target is None:
            raise UserError(f"账号「{username}」不存在")
        target.update(hash_password(password))
        _write_raw(data)
    logger.info("已重置账号口令：%s", username)
    return _public(target)


def delete_user(username: str) -> None:
    """删除账号。"""
    with _LOCK:
        _seed_if_needed()
        data = _read_raw()
        target = None
        for user in data["users"]:
            if user.get("username") == username:
                target = user
                break
        if target is None:
            raise UserError(f"账号「{username}」不存在")
        if target.get("builtin"):
            raise UserError("内置管理员账号不能删除")
        data["users"] = [u for u in data["users"] if u.get("username") != username]
        _write_raw(data)
    logger.info("已删除账号：%s", username)


def admin_count() -> int:
    """统计启用中的管理员数量（用于防止把最后一个管理员降级/禁用）。"""
    _seed_if_needed()
    with _LOCK:
        users = _read_raw()["users"]
    return sum(
        1 for u in users if u.get("role") == ROLE_ADMIN and bool(u.get("enabled", True))
    )


def ensure_admin_remains(username: str) -> None:
    """降级 / 禁用 / 删除前调用：确保至少还留一个启用的管理员。"""
    user = get_user(username)
    if user is None:
        return
    if user.get("role") != ROLE_ADMIN or not user.get("enabled", True):
        return
    if admin_count() <= 1:
        raise UserError("系统至少需要保留一个启用中的管理员账号")

"""轻量令牌认证 —— 供前端登录门禁使用。

设计取舍：
  - 不引入 JWT 第三方库，用标准库 ``hmac`` + ``base64`` 手写一个紧凑令牌；
  - 令牌自包含（用户名 + 角色 + 过期时间 + 签名），后端无状态，重启不失效；
  - 签名密钥持久化在数据目录，因此服务重启后旧令牌依然可用。

会话超时
--------
令牌有效期默认 **15 分钟**（``AUTH_TOKEN_TTL``），并且是**滑动过期**：
每次带令牌的请求通过校验后，中间件都会重签一枚新令牌并通过
``X-Refresh-Token`` 响应头下发，前端自动替换本地副本。

于是：
  - 一直有人在操作的会话 —— 令牌不断续期，不会被踢出去；
  - 闲置超过 15 分钟的会话 —— 令牌过期，后续请求返回 401，
    前端拦截器把用户送回登录页。

账号口令来自本地账号库 ``storage/users.json``（见 ``app/services/users.py``），
首次启动时会把环境变量里的默认管理员（AUTH_USERNAME / AUTH_PASSWORD）播种进去。
"""
from __future__ import annotations

import base64
import hmac
import json
import secrets
import time
from typing import Any, Dict, Optional, Tuple

from fastapi import HTTPException, Request

from app.core.config import settings
from app.core.paths import data_dir


def _load_or_create_secret() -> bytes:
    """读取持久化的签名密钥；不存在则生成并落盘。

    密钥存在 ``<数据目录>/storage/.session_secret``。
    持久化的意义：服务重启后，用户不必重新登录 ——
    令牌是自包含且带签名的，密钥稳定即可继续校验。
    """
    path = data_dir() / "storage" / ".session_secret"
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.is_file():
            raw = path.read_text(encoding="utf-8").strip()
            if raw:
                return bytes.fromhex(raw)
        raw = secrets.token_bytes(32)
        path.write_text(raw.hex(), encoding="utf-8")
        return raw
    except OSError:
        # 数据目录不可写时退化为进程级密钥（重启即失效，不影响功能）
        return secrets.token_bytes(32)


# 签名密钥：持久化到数据目录，重启不失效
_SECRET = _load_or_create_secret()

# 令牌有效期（秒）：默认 15 分钟（会话超时）
_TTL = int(getattr(settings, "auth_token_ttl", 0) or 15 * 60)


def _b64e(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _b64d(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def _sign(payload: bytes) -> bytes:
    return hmac.new(_SECRET, payload, "sha256").digest()


def _encode(payload: Dict[str, Any]) -> str:
    body = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode()
    return f"{_b64e(body)}.{_b64e(_sign(body))}"


def token_ttl() -> int:
    """当前令牌有效期（秒）。"""
    return _TTL


def issue_token(username: str, role: str = "operator") -> Tuple[str, int]:
    """签发令牌，返回 (token, expires_in)。"""
    now = int(time.time())
    payload = {
        "sub": username,
        "role": role,
        "exp": now + _TTL,
        "iat": now,
    }
    return _encode(payload), _TTL


def decode_token(token: str) -> Optional[Dict[str, Any]]:
    """校验令牌签名与有效期；非法返回 None。

    注意：这里**必须捕获所有异常**并返回 None ——
    令牌来自客户端，可能被截断、被篡改、格式不对。
    一旦漏出异常，中间件会返回 500 而不是 401，
    前端就识别不出「登录已失效」，只能看到一个无意义的服务器错误。
    """
    if not token:
        return None
    try:
        body_b64, sig_b64 = token.split(".", 1)
        body = _b64d(body_b64)
        expected = _sign(body)
        signature = _b64d(sig_b64)
    except Exception:  # noqa: BLE001 —— 令牌格式非法一律当作未登录
        return None
    if not hmac.compare_digest(signature, expected):
        return None
    try:
        payload = json.loads(body.decode())
    except Exception:  # noqa: BLE001
        return None
    if not isinstance(payload, dict):
        return None
    try:
        expired = int(payload.get("exp", 0)) < int(time.time())
    except (TypeError, ValueError):
        return None
    if expired:
        return None
    return payload


def token_expiry(token: str) -> Optional[int]:
    """从令牌里读出过期时间戳（不验签，仅供前端参考）。"""
    if not token:
        return None
    try:
        body_b64 = token.split(".", 1)[0]
        payload = json.loads(_b64d(body_b64).decode())
        return int(payload.get("exp", 0))
    except Exception:  # noqa: BLE001
        return None


def extract_bearer(request: Request) -> Optional[str]:
    """从 Authorization 头（Bearer xxx）或 ``token`` 查询参数里取令牌。"""
    header = request.headers.get("authorization") or ""
    if header.lower().startswith("bearer "):
        token = header[7:].strip()
        if token:
            return token
    token = request.query_params.get("token")
    return token.strip() if token else None


def current_user(request: Request) -> Dict[str, Any]:
    """FastAPI 依赖：未登录抛 401。"""
    token = extract_bearer(request)
    payload = decode_token(token) if token else None
    if payload is None:
        raise HTTPException(status_code=401, detail="登录已失效，请重新登录")
    return payload


def require_admin(request: Request) -> Dict[str, Any]:
    """FastAPI 依赖：必须是管理员角色。"""
    payload = current_user(request)
    if payload.get("role") != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    return payload

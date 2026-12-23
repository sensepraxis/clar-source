"""认证路由 —— 登录 / 登出 / 当前用户 / 修改自己的密码。

约定：
  - ``POST /api/auth/login``  →  { token, username, role, display_name, expires_in }
  - ``GET  /api/auth/me``     →  { username, role, display_name }
  - ``POST /api/auth/logout`` →  { ok: true }（前端清本地令牌即可，服务端无状态）
  - ``POST /api/auth/password`` → 修改自己的密码
"""
from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request

from app.core.auth import current_user, issue_token, token_ttl
from app.services import users

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login")
def login(payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """校验账号口令并签发令牌。"""
    payload = payload or {}
    username = str(payload.get("username") or "").strip()
    password = str(payload.get("password") or "")

    if not username or not password:
        raise HTTPException(status_code=400, detail="请输入账号与密码")

    user = users.authenticate(username, password)
    if user is None:
        raise HTTPException(status_code=401, detail="账号或密码不正确")

    token, expires_in = issue_token(user["username"], user.get("role", "operator"))
    return {
        "token": token,
        "username": user["username"],
        "display_name": user.get("display_name", ""),
        "role": user.get("role", "operator"),
        "expires_in": expires_in,
    }


@router.get("/me")
def me(request: Request) -> Dict[str, Any]:
    """返回当前登录用户（令牌无效则 401）。"""
    payload = current_user(request)
    username = payload.get("sub", "")
    public = users.get_public_user(username) or {}
    return {
        "username": username,
        "role": payload.get("role", public.get("role", "operator")),
        "display_name": public.get("display_name", username),
        "expires_in": token_ttl(),
    }


@router.post("/logout")
def logout() -> Dict[str, Any]:
    """登出。令牌为无状态自包含令牌，服务端无需清理。"""
    return {"ok": True}


@router.post("/password")
def change_password(
    request: Request, payload: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """修改当前登录用户自己的密码。"""
    me_payload = current_user(request)
    username = me_payload.get("sub", "")
    payload = payload or {}
    old_password = str(payload.get("old_password") or "")
    new_password = str(payload.get("new_password") or "")

    user = users.get_user(username)
    if user is None:
        raise HTTPException(status_code=404, detail="账号不存在")
    if not users.verify_password(old_password, user):
        raise HTTPException(status_code=400, detail="原密码不正确")
    if not new_password or len(new_password) < users.MIN_PASSWORD_LENGTH:
        raise HTTPException(
            status_code=400, detail=f"新密码至少 {users.MIN_PASSWORD_LENGTH} 位"
        )
    if old_password == new_password:
        raise HTTPException(status_code=400, detail="新密码不能与原密码相同")

    users.set_password(username, new_password)
    return {"ok": True, "message": "密码已修改，请重新登录"}

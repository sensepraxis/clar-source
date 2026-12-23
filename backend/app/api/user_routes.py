"""账号管理路由（管理员）。"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request

from app.core.auth import current_user, require_admin
from app.services import users

router = APIRouter(prefix="/users", tags=["users"])


@router.get("")
def list_users(_: Dict[str, Any] = Depends(current_user)) -> List[Dict[str, Any]]:
    return users.list_users()


@router.post("")
def create_user(
    payload: Dict[str, Any], _: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    try:
        return users.create_user(
            username=str(payload.get("username") or ""),
            password=str(payload.get("password") or ""),
            display_name=str(payload.get("display_name") or ""),
            role=str(payload.get("role") or users.ROLE_OPERATOR),
            enabled=bool(payload.get("enabled", True)),
        )
    except users.UserError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/{username}")
def update_user(
    username: str,
    payload: Dict[str, Any],
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        return users.update_user(
            username=username,
            display_name=payload.get("display_name"),
            role=payload.get("role"),
            enabled=payload.get("enabled"),
        )
    except users.UserError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{username}/password")
def set_password(
    username: str,
    payload: Dict[str, Any],
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        return users.set_password(username, str(payload.get("password") or ""))
    except users.UserError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{username}")
def delete_user(
    username: str, _: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    try:
        users.ensure_admin_remains(username)
        users.delete_user(username)
        return {"ok": True}
    except users.UserError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

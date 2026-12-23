"""FastAPI 应用入口。

开发：只提供 /api；前端由 Vite 另起。
打包 / 本机 B/S：若存在 www/index.html，则同端口托管前端静态站。
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.auth_routes import router as auth_router
from app.api.routes import router
from app.api.user_routes import router as user_router
from app.core.auth import decode_token, extract_bearer, issue_token
from app.core.config import settings
from app.core.logger import setup_logging
from app.core.paths import ensure_data_dirs, web_dir
from app.services import drugs as drugs_svc
from app.services import seed as seed_svc
from app.services import trace as trace_svc
from app.services.db import init_db

setup_logging()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_data_dirs()
    init_db()
    # 首次启动播种字典、默认关联规则与演示数据
    try:
        _seed_initial_data()
    except Exception as exc:  # noqa: BLE001
        logging.getLogger(__name__).warning("初始数据播种失败：%s", exc)
    yield


def _seed_initial_data() -> None:
    """播种字典 / 关联规则 / 演示数据（幂等）。"""
    from app.services.db import conn, tx

    with conn() as c:
        drugs_svc.seed_builtin_drugs()
    with conn() as c:
        trace_svc.seed_default_rules()
    with tx() as c:
        seed_svc.seed_demo_data()


app = FastAPI(
    title=settings.app_name or "澄源 · 水产养殖药残监测",
    version="1.0",
    description="水产养殖药残监测数据的智能化收集、预警、分析服务",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix=settings.api_prefix)
app.include_router(router, prefix=settings.api_prefix)
app.include_router(user_router, prefix=settings.api_prefix)


# ── 登录门禁 ────────────────────────────────────────────────────────────────
_PUBLIC_PATHS = {
    f"{settings.api_prefix}/auth/login",
    f"{settings.api_prefix}/auth/logout",
    f"{settings.api_prefix}/auth/me",
    f"{settings.api_prefix}/health",
}


async def _drain_body(request: Request) -> None:
    try:
        async for _ in request.stream():
            pass
    except Exception:  # noqa: BLE001
        pass


@app.middleware("http")
async def auth_gate(request: Request, call_next):
    path = request.url.path.rstrip("/") or "/"
    if path in _PUBLIC_PATHS or not path.startswith(settings.api_prefix):
        return await call_next(request)

    token = extract_bearer(request)
    payload = decode_token(token) if token else None
    if payload is None:
        await _drain_body(request)
        return JSONResponse(
            status_code=401,
            content={"detail": "登录已失效，请重新登录"},
        )

    response = await call_next(request)

    if response.status_code < 400:
        try:
            refreshed, expires_in = issue_token(
                payload.get("sub", ""), payload.get("role", "operator")
            )
            response.headers["X-Refresh-Token"] = refreshed
            response.headers["X-Token-Expires-In"] = str(expires_in)
        except Exception:  # noqa: BLE001
            pass
    return response


def _mount_spa(application: FastAPI) -> None:
    """托管前端 build 产物；无 www 时保持纯 API（开发态）。"""
    root = web_dir()
    if root is None:

        @application.get("/")
        def root_api() -> dict:
            return {
                "app": settings.app_name or "澄源",
                "api": settings.api_prefix,
                "docs": "/docs",
                "mode": "api",
            }

        @application.get("/{full_path:path}")
        def api_only_notice(full_path: str) -> JSONResponse:
            """纯 API 模式下命中前端路由时给出可操作的提示，而不是裸 404。"""
            if full_path.startswith("api") or full_path in {
                "docs",
                "openapi.json",
                "redoc",
            }:
                return JSONResponse(status_code=404, content={"detail": "Not Found"})
            return JSONResponse(
                status_code=503,
                content={
                    "detail": "前端资源尚未就绪，当前为纯 API 模式",
                    "hint": "请先执行 frontend 的 npm run build，或在开发态访问 http://127.0.0.1:5173",
                    "api_docs": "/docs",
                },
            )

        return

    assets = root / "assets"
    if assets.is_dir():
        application.mount(
            "/assets",
            StaticFiles(directory=str(assets)),
            name="assets",
        )

    index = root / "index.html"

    @application.get("/")
    def spa_index() -> FileResponse:
        return FileResponse(index)

    @application.get("/{full_path:path}")
    def spa_fallback(full_path: str) -> FileResponse:
        # API / 文档由上面的路由处理；这里只服务前端资源与 SPA history fallback
        if full_path.startswith("api") or full_path in {
            "docs",
            "openapi.json",
            "redoc",
        }:
            return JSONResponse(status_code=404, content={"detail": "Not Found"})
        candidate = (root / full_path).resolve()
        try:
            candidate.relative_to(root.resolve())
        except ValueError:
            return FileResponse(index)
        if candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(index)


_mount_spa(app)

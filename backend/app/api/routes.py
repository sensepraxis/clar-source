"""业务主路由 —— 元信息、环节、检测数据、字典、主体、统计、预警、溯源。

所有 ``/api/*``（除 ``/auth/*`` 与 ``/health``）都需要 Bearer 令牌 —— 由
``main.py`` 的中间件统一把关，这里的路由只处理业务逻辑。
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response

from app.core.auth import current_user, require_admin
from app.core.config import settings
from app.services import alerts as alerts_svc
from app.services import constants as C
from app.services import drugs as drugs_svc
from app.services import importer as importer_svc
from app.services import records as records_svc
from app.services import stats as stats_svc
from app.services import subjects as subjects_svc
from app.services import trace as trace_svc
from app.services.db import conn, tx

router = APIRouter(tags=["business"])


def _operator(request: Request) -> str:
    payload = current_user(request)
    return str(payload.get("sub") or "")


# ---------------------------------------------------------------- 元信息


@router.get("/health")
def health() -> Dict[str, Any]:
    """健康检查（公开）。"""
    return {"ok": True, "app": settings.app_name or "澄源"}


@router.get("/meta")
def meta() -> Dict[str, Any]:
    """前端启动时拉一次：环节定义、环节特有字段、判定规则等静态元信息。"""
    return {
        "app_name": settings.app_name or "澄源",
        "stages": C.STAGES,
        "stage_order": C.STAGE_ORDER,
        "risk_levels": C.RISK_LEVELS,
        "judgements": list(C.JUDGEMENTS),
        "subject_types": C.SUBJECT_TYPES,
        "link_match_fields": C.LINK_MATCH_FIELDS,
        "alert_levels": C.ALERT_LEVELS,
    }


# ---------------------------------------------------------------- 字典


@router.get("/drugs")
def list_drugs() -> List[Dict[str, Any]]:
    """药品字典（驱动宽表列与统计）。"""
    with conn() as c:
        return drugs_svc.list_drugs(c)


@router.post("/drugs")
def create_drug(
    payload: Dict[str, Any], _: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    """新增药物参数（字典驱动扩展宽表列）。"""
    try:
        return drugs_svc.create_drug(payload)
    except drugs_svc.DrugError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/drugs/{code}")
def update_drug(
    code: str,
    payload: Dict[str, Any],
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    """修改药物参数（限量值调整后可触发全量重判定）。"""
    try:
        result = drugs_svc.update_drug(code, payload)
        if payload.get("rescan"):
            with tx() as c:
                alerts_svc.rescan_all(c)
        return result
    except drugs_svc.DrugError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/drugs/{code}")
def delete_drug(
    code: str, _: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    try:
        drugs_svc.delete_drug(code)
        return {"ok": True}
    except drugs_svc.DrugError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/drugs/rescan")
def rescan(_: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    """按当前字典限量值重跑全量判定与预警。"""
    with tx() as c:
        n = alerts_svc.rescan_all(c)
    return {"ok": True, "alerts_created": n}


# ---------------------------------------------------------------- 检测数据


@router.get("/records")
def list_records(
    request: Request,
    stage: str = Query(...),
    keyword: str = "",
    judgement: str = "",
    risk_level: str = "",
    subject_id: Optional[int] = None,
    species: str = "",
    date_from: str = "",
    date_to: str = "",
    drug_code: str = "",
    page: int = 1,
    page_size: int = 20,
) -> Dict[str, Any]:
    """某环节的检测数据列表（各环节独立列表）。"""
    if not C.is_valid_stage(stage):
        raise HTTPException(status_code=400, detail=f"无效的环节：{stage}")
    with conn() as c:
        return records_svc.list_records(
            c,
            stage=stage,
            keyword=keyword,
            judgement=judgement,
            risk_level=risk_level,
            subject_id=subject_id,
            species=species,
            date_from=date_from,
            date_to=date_to,
            drug_code=drug_code,
            page=page,
            page_size=page_size,
        )


@router.get("/records/{record_id}")
def get_record(record_id: int) -> Dict[str, Any]:
    with conn() as c:
        item = records_svc.get_record(c, record_id)
    if item is None:
        raise HTTPException(status_code=404, detail="检测数据不存在")
    return item


@router.post("/records")
def create_record(
    request: Request, payload: Dict[str, Any]
) -> Dict[str, Any]:
    """新增检测数据（自动判定 + 自动生成预警）。"""
    operator = _operator(request)
    try:
        with tx() as c:
            item = records_svc.create_record(c, payload, operator)
            alerts_svc.scan_record(c, int(item["id"]))
            return item
    except records_svc.RecordError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/records/{record_id}")
def update_record(record_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
    """修改检测数据。"""
    try:
        with tx() as c:
            item = records_svc.update_record(c, record_id, payload)
            alerts_svc.scan_record(c, record_id)
            return item
    except records_svc.RecordError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/records/{record_id}")
def delete_record(record_id: int) -> Dict[str, Any]:
    try:
        with tx() as c:
            records_svc.delete_record(c, record_id)
        return {"ok": True}
    except records_svc.RecordError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/records/bulk-delete")
def bulk_delete(payload: Dict[str, Any]) -> Dict[str, Any]:
    ids = payload.get("ids") or []
    if not isinstance(ids, list):
        raise HTTPException(status_code=400, detail="ids 必须是数组")
    with tx() as c:
        n = records_svc.delete_records(c, [int(i) for i in ids])
    return {"ok": True, "deleted": n}


# ---------------------------------------------------------------- 导入导出


@router.get("/stages/{stage}/import-template")
def import_template(stage: str) -> Dict[str, Any]:
    """某环节的导入模板结构（含字典药物列）。"""
    try:
        return records_svc.build_import_template(stage)
    except records_svc.RecordError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/stages/{stage}/import-template.xlsx")
def import_template_xlsx(stage: str) -> Response:
    """下载某环节的 Excel 导入模板。"""
    try:
        content, filename = importer_svc.build_template_xlsx(stage)
    except importer_svc.ImportError_ as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    from urllib.parse import quote

    return Response(
        content=content,
        media_type=(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
        headers={
            "Content-Disposition": (
                f"attachment; filename*=UTF-8''{quote(filename)}"
            )
        },
    )


@router.post("/stages/{stage}/import/preview")
async def import_preview(stage: str, file: UploadFile = File(...)) -> Dict[str, Any]:
    """导入预检。"""
    content = await file.read()
    filename = file.filename or "upload.xlsx"
    try:
        return importer_svc.preview_import(filename, content, stage)
    except importer_svc.ImportError_ as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/stages/{stage}/import")
async def import_records(
    request: Request, stage: str, file: UploadFile = File(...)
) -> Dict[str, Any]:
    """导入检测数据。"""
    operator = _operator(request)
    content = await file.read()
    filename = file.filename or "upload.xlsx"
    try:
        with tx() as c:
            result = importer_svc.import_records(
                c, filename, content, stage, operator=operator
            )
            for item in result.get("_ids", []):
                alerts_svc.scan_record(c, item)
    except importer_svc.ImportError_ as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    result.pop("_ids", None)
    return result


@router.get("/stages/{stage}/export")
def export_records(stage: str, ids: str = "") -> Response:
    """导出某环节检测数据。"""
    record_ids: Optional[List[int]] = None
    if ids:
        record_ids = [int(x) for x in ids.split(",") if x.strip()]
    try:
        with conn() as c:
            content, filename = importer_svc.export_records_xlsx(c, stage, record_ids)
    except importer_svc.ImportError_ as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    from urllib.parse import quote

    return Response(
        content=content,
        media_type=(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"
        },
    )


# ---------------------------------------------------------------- 主体


@router.get("/subjects")
def list_subjects(
    keyword: str = "",
    subject_type: str = "",
    chain_name: str = "",
    page: int = 1,
    page_size: int = 20,
) -> Dict[str, Any]:
    with conn() as c:
        return subjects_svc.list_subjects(
            c,
            keyword=keyword,
            subject_type=subject_type,
            chain_name=chain_name,
            page=page,
            page_size=page_size,
        )


@router.get("/subjects/{subject_id}")
def get_subject(subject_id: int) -> Dict[str, Any]:
    with conn() as c:
        item = subjects_svc.get_subject(c, subject_id)
    if item is None:
        raise HTTPException(status_code=404, detail="主体不存在")
    return item


@router.post("/subjects")
def create_subject(payload: Dict[str, Any]) -> Dict[str, Any]:
    try:
        with tx() as c:
            return subjects_svc.create_subject(c, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/subjects/{subject_id}")
def update_subject(subject_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
    try:
        with tx() as c:
            return subjects_svc.update_subject(c, subject_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/subjects/{subject_id}")
def delete_subject(subject_id: int) -> Dict[str, Any]:
    try:
        with tx() as c:
            subjects_svc.delete_subject(c, subject_id)
        return {"ok": True}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ---------------------------------------------------------------- 统计


@router.get("/stats/overview")
def stats_overview(months: int = 12) -> Dict[str, Any]:
    """总览看板（全链条）。"""
    with conn() as c:
        return stats_svc.overview(c, months=months)


@router.get("/stats/stage/{stage}")
def stats_stage(stage: str, months: int = 12) -> Dict[str, Any]:
    """某环节统计（按该环节独立口径）。"""
    if not C.is_valid_stage(stage):
        raise HTTPException(status_code=400, detail=f"无效的环节：{stage}")
    with conn() as c:
        return stats_svc.stage_stats(c, stage, months=months)


# ---------------------------------------------------------------- 预警


@router.get("/alerts")
def list_alerts(
    status: str = "",
    level: str = "",
    stage: str = "",
    alert_type: str = "",
    page: int = 1,
    page_size: int = 20,
) -> Dict[str, Any]:
    with conn() as c:
        return alerts_svc.list_alerts(
            c,
            status=status,
            level=level,
            stage=stage,
            alert_type=alert_type,
            page=page,
            page_size=page_size,
        )


@router.post("/alerts/{alert_id}/handle")
def handle_alert(
    alert_id: int, request: Request, payload: Dict[str, Any]
) -> Dict[str, Any]:
    operator = _operator(request)
    status = str(payload.get("status") or "handled")
    note = str(payload.get("note") or "")
    try:
        with tx() as c:
            return alerts_svc.handle_alert(c, alert_id, status, operator, note)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ---------------------------------------------------------------- 溯源


@router.get("/trace/rules")
def list_rules() -> List[Dict[str, Any]]:
    with conn() as c:
        return trace_svc.list_rules(c)


@router.post("/trace/rules")
def create_rule(
    payload: Dict[str, Any], _: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    try:
        with tx() as c:
            return trace_svc.create_rule(c, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/trace/rules/{rule_id}")
def update_rule(
    rule_id: int,
    payload: Dict[str, Any],
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        with tx() as c:
            return trace_svc.update_rule(c, rule_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/trace/rules/{rule_id}")
def delete_rule(
    rule_id: int, _: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    try:
        with tx() as c:
            trace_svc.delete_rule(c, rule_id)
        return {"ok": True}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/trace/candidates")
def trace_candidates(
    from_stage: str = "",
    to_stage: str = "",
    rule_id: Optional[int] = None,
    limit: int = 100,
) -> Dict[str, Any]:
    """按规则生成关联候选（不自动建立，等管理员确认）。"""
    with conn() as c:
        return trace_svc.find_candidates(
            c, from_stage=from_stage, to_stage=to_stage, rule_id=rule_id, limit=limit
        )


@router.get("/trace/links")
def list_links(
    status: str = "", stage: str = "", page: int = 1, page_size: int = 20
) -> Dict[str, Any]:
    with conn() as c:
        return trace_svc.list_links(c, status=status, stage=stage, page=page, page_size=page_size)


@router.post("/trace/links")
def create_link(
    request: Request, payload: Dict[str, Any]
) -> Dict[str, Any]:
    """建立关联（管理员确认后可生效）。"""
    operator = _operator(request)
    try:
        with tx() as c:
            return trace_svc.create_link(
                c,
                from_record_id=int(payload.get("from_record_id") or 0),
                to_record_id=int(payload.get("to_record_id") or 0),
                operator=operator,
                rule_id=payload.get("rule_id"),
                match_fields=payload.get("matched_fields"),
                match_score=float(payload.get("match_score") or 0),
                note=str(payload.get("note") or ""),
                auto_confirm=bool(payload.get("auto_confirm")),
            )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/trace/links/{link_id}/confirm")
def confirm_link(
    link_id: int, request: Request, _: Dict[str, Any] = Depends(require_admin)
) -> Dict[str, Any]:
    operator = _operator(request)
    try:
        with tx() as c:
            return trace_svc.confirm_link(c, link_id, operator)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/trace/links/{link_id}/reject")
def reject_link(
    link_id: int,
    request: Request,
    payload: Optional[Dict[str, Any]] = None,
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    operator = _operator(request)
    try:
        with tx() as c:
            trace_svc.reject_link(
                c, link_id, operator, str((payload or {}).get("note") or "")
            )
        return {"ok": True}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/trace/links/{link_id}")
def unlink(
    link_id: int,
    request: Request,
    payload: Optional[Dict[str, Any]] = None,
    _: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    """解除关联（写日志）。"""
    operator = _operator(request)
    try:
        with tx() as c:
            trace_svc.unlink(
                c, link_id, operator, str((payload or {}).get("note") or "")
            )
        return {"ok": True}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/trace/logs")
def list_logs(page: int = 1, page_size: int = 30) -> Dict[str, Any]:
    with conn() as c:
        return trace_svc.list_logs(c, page=page, page_size=page_size)


@router.get("/trace/path/{record_id}")
def trace_path(record_id: int) -> Dict[str, Any]:
    """逆向追踪：从该条记录回溯到苗种端（含各环节检测结果）。"""
    try:
        with conn() as c:
            return trace_svc.trace_path(c, record_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/trace/market-entries")
def market_entries() -> Dict[str, Any]:
    """市场端入口列表 —— 逆向追踪从这里开始。"""
    with conn() as c:
        rows = records_svc.list_records(
            c, stage=C.STAGE_MARKET, page=1, page_size=200
        )
        links = trace_svc.list_links(c, status="confirmed", page=1, page_size=500)["items"]
    confirmed = {
        int(item["to"]["id"])
        for item in links
        if item.get("to") and item["to"].get("id") is not None
    }
    for item in rows["items"]:
        item["has_upstream"] = int(item["id"]) in confirmed
        item["stage_label"] = C.stage_label(item["stage"])
    return rows

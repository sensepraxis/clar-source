"""统计分析 —— 各环节独立口径 + 全局看板。

口径声明在 ``constants.STAGE_MAP[stage]["stat_caliber"]``，
本模块只负责按声明计算，前端负责把口径文案一起展示出来，
避免「同一张图两个环节算法不同」却没人说得清。

五环节各自的合格率分母定义见 ``stat_caliber["denominator"]``：
- 苗种 / 养殖 / 加工 / 贮运 / 市场 均以**该环节的有效检测批次**为分母；
- 区别在于**指标侧重**不同（禁用药检出率、超标率、冷链达标率……）。
"""
from __future__ import annotations

import json
import sqlite3
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from app.services import constants as C
from app.services.db import fetch_all, loads


def _pct(numerator: int, denominator: int) -> float:
    if not denominator:
        return 0.0
    return round(numerator / denominator * 100, 2)


def _month_keys(records: List[Dict[str, Any]]) -> List[str]:
    months = sorted({str(r.get("sample_date") or "")[:7] for r in records if r.get("sample_date")})
    return months


def _risk_of(row: Dict[str, Any]) -> str:
    return str(row.get("risk_level") or "normal")


# ---------------------------------------------------------------- 单环节


def stage_stats(c: sqlite3.Connection, stage: str, months: int = 12) -> Dict[str, Any]:
    """某环节的统计（按该环节口径）。"""
    if not C.is_valid_stage(stage):
        raise ValueError(f"无效的环节：{stage}")
    meta = C.STAGE_MAP[stage]

    rows = fetch_all(
        c,
        """
        SELECT r.*, s.name AS subject_name
        FROM detection_records r LEFT JOIN subjects s ON s.id = r.subject_id
        WHERE r.stage = ?
        """,
        (stage,),
    )
    total = len(rows)
    passed = sum(1 for r in rows if r.get("judgement") == "合格")
    failed = sum(1 for r in rows if r.get("judgement") == "不合格")
    unjudged = total - passed - failed

    risk_counter = Counter(_risk_of(r) for r in rows)
    judgement_counter = Counter(str(r.get("judgement") or "未判定") for r in rows)

    # 禁用药检出率
    exceed_rows = [r for r in rows if loads(r.get("exceed_items"), [])]
    forbidden_rows = []
    for r in exceed_rows:
        items = loads(r.get("exceed_items"), []) or []
        if any(x.get("forbidden") for x in items if isinstance(x, dict)):
            forbidden_rows.append(r)
    forbidden_hits = len(forbidden_rows)

    # 平均超标倍数
    ratios: List[float] = []
    for r in exceed_rows:
        for x in loads(r.get("exceed_items"), []) or []:
            if isinstance(x, dict) and x.get("ratio"):
                ratios.append(float(x["ratio"]))
    avg_exceed = round(sum(ratios) / len(ratios), 2) if ratios else 0.0

    # 环节特有指标
    extra_metrics: Dict[str, Any] = {}
    if stage == C.STAGE_STORAGE:
        durations = []
        cold_ok = cold_total = 0
        for r in rows:
            temp = r.get("temp_c")
            dur = r.get("duration_hours")
            if dur not in (None, ""):
                try:
                    durations.append(float(dur))
                except (TypeError, ValueError):
                    pass
            if temp not in (None, ""):
                cold_total += 1
                try:
                    if float(temp) <= 4:
                        cold_ok += 1
                except (TypeError, ValueError):
                    pass
        extra_metrics["cold_chain_rate"] = _pct(cold_ok, cold_total)
        extra_metrics["avg_duration"] = (
            round(sum(durations) / len(durations), 1) if durations else 0.0
        )
    elif stage == C.STAGE_AQUACULTURE:
        extra_metrics["farmer_count"] = len(
            {r.get("subject_name") for r in rows if r.get("subject_name")}
        )
    elif stage == C.STAGE_MARKET:
        extra_metrics["region_count"] = len(
            {
                r.get("market_name")
                for r in rows
                if r.get("market_name")
            }
        )
    elif stage == C.STAGE_SEEDLING:
        extra_metrics["avg_species"] = len(
            {r.get("species") for r in rows if r.get("species")}
        )

    metrics: Dict[str, Any] = {
        "total": total,
        "passed": passed,
        "failed": failed,
        "unjudged": unjudged,
        "batch_pass_rate": _pct(passed, total),
        "exceed_rate": _pct(failed, total),
        "forbidden_rate": _pct(forbidden_hits, total),
        "avg_exceed": avg_exceed,
    }
    metrics.update(extra_metrics)

    # 月度趋势
    month_map: Dict[str, Dict[str, int]] = defaultdict(
        lambda: {"total": 0, "passed": 0, "failed": 0}
    )
    for r in rows:
        key = str(r.get("sample_date") or "")[:7]
        if not key:
            continue
        bucket = month_map[key]
        bucket["total"] += 1
        if r.get("judgement") == "合格":
            bucket["passed"] += 1
        elif r.get("judgement") == "不合格":
            bucket["failed"] += 1
    all_months = sorted(month_map.keys())[-months:]
    trend = [
        {
            "month": m,
            "total": month_map[m]["total"],
            "passed": month_map[m]["passed"],
            "failed": month_map[m]["failed"],
            "pass_rate": _pct(month_map[m]["passed"], month_map[m]["total"]),
        }
        for m in all_months
    ]

    # 参数检出排行（按超标次数）
    exceed_counter: Counter = Counter()
    for r in exceed_rows:
        for x in loads(r.get("exceed_items"), []) or []:
            if isinstance(x, dict) and x.get("code"):
                exceed_counter[str(x["code"])] += 1
    rank = [
        {"code": code, "count": n}
        for code, n in exceed_counter.most_common(10)
    ]

    # 品种分布
    species_counter = Counter(str(r.get("species") or "未知") for r in rows)

    # 区域分布
    region_counter = Counter(str(r.get("origin") or "未知") for r in rows)

    return {
        "stage": stage,
        "stage_label": meta["label"],
        "stage_color": meta["color"],
        "caliber": meta["stat_caliber"],
        "metrics": metrics,
        "risk_distribution": [
            {
                "level": level,
                "label": C.RISK_LEVELS[level]["label"],
                "color": C.RISK_LEVELS[level]["color"],
                "count": risk_counter.get(level, 0),
            }
            for level in ("normal", "watch", "warn", "severe")
        ],
        "judgement_distribution": [
            {"name": k, "value": judgement_counter.get(k, 0)}
            for k in ("合格", "不合格", "未判定")
        ],
        "trend": trend,
        "exceed_rank": rank,
        "species_distribution": [
            {"name": k, "value": v} for k, v in species_counter.most_common(10)
        ],
        "region_distribution": [
            {"name": k, "value": v} for k, v in region_counter.most_common(10)
        ],
    }


# ---------------------------------------------------------------- 全局看板


def overview(c: sqlite3.Connection, months: int = 12) -> Dict[str, Any]:
    """总览看板 —— 全链条一屏。"""
    rows = fetch_all(
        c,
        """
        SELECT r.*, s.name AS subject_name
        FROM detection_records r LEFT JOIN subjects s ON s.id = r.subject_id
        """,
    )
    total = len(rows)
    passed = sum(1 for r in rows if r.get("judgement") == "合格")
    failed = sum(1 for r in rows if r.get("judgement") == "不合格")

    stage_rows: List[Dict[str, Any]] = []
    for stage in C.STAGE_ORDER:
        sub = [r for r in rows if r.get("stage") == stage]
        sub_passed = sum(1 for r in sub if r.get("judgement") == "合格")
        exceed = [r for r in sub if loads(r.get("exceed_items"), [])]
        forbidden = [
            r
            for r in exceed
            if any(
                x.get("forbidden")
                for x in (loads(r.get("exceed_items"), []) or [])
                if isinstance(x, dict)
            )
        ]
        stage_rows.append(
            {
                "stage": stage,
                "label": C.STAGE_MAP[stage]["short"],
                "full_label": C.STAGE_MAP[stage]["label"],
                "color": C.STAGE_MAP[stage]["color"],
                "total": len(sub),
                "passed": sub_passed,
                "failed": len(sub) - sub_passed,
                "pass_rate": _pct(sub_passed, len(sub)),
                "exceed_count": len(exceed),
                "forbidden_count": len(forbidden),
                "caliber": C.STAGE_MAP[stage]["stat_caliber"],
            }
        )

    # 全链条月度趋势
    month_map: Dict[str, Dict[str, int]] = defaultdict(
        lambda: {"total": 0, "passed": 0, "failed": 0}
    )
    for r in rows:
        key = str(r.get("sample_date") or "")[:7]
        if not key:
            continue
        month_map[key]["total"] += 1
        if r.get("judgement") == "合格":
            month_map[key]["passed"] += 1
        elif r.get("judgement") == "不合格":
            month_map[key]["failed"] += 1
    months_keys = sorted(month_map.keys())[-months:]
    overall_trend = [
        {
            "month": m,
            "total": month_map[m]["total"],
            "passed": month_map[m]["passed"],
            "failed": month_map[m]["failed"],
            "pass_rate": _pct(month_map[m]["passed"], month_map[m]["total"]),
        }
        for m in months_keys
    ]

    # 各环节月度趋势（堆叠面积/折线）
    stage_trend: List[Dict[str, Any]] = []
    for m in months_keys:
        item: Dict[str, Any] = {"month": m}
        for stage in C.STAGE_ORDER:
            sub = [
                r
                for r in rows
                if r.get("stage") == stage and str(r.get("sample_date") or "")[:7] == m
            ]
            item[stage] = len(sub)
        stage_trend.append(item)

    # 参数维度总览
    drug_counter: Counter = Counter()
    drug_exceed: Counter = Counter()
    for r in rows:
        for x in loads(r.get("exceed_items"), []) or []:
            if isinstance(x, dict) and x.get("code"):
                drug_exceed[str(x["code"])] += 1
        results = loads(r.get("drug_results"), {}) or {}
        for code, entry in results.items():
            if not isinstance(entry, dict):
                continue
            if entry.get("nd"):
                continue
            value = entry.get("value")
            if value in (None, ""):
                continue
            try:
                if float(value) > 0:
                    drug_counter[str(code)] += 1
            except (TypeError, ValueError):
                continue

    drug_rows = fetch_all(
        c, "SELECT * FROM drug_items WHERE enabled = 1 ORDER BY sort_order, id"
    )
    drug_overview = [
        {
            "code": d["code"],
            "name": d["name"],
            "unit": d["unit"],
            "category": d["category"],
            "forbidden": bool(d["is_forbidden"]),
            "limit": d["limit_value"],
            "detected": drug_counter.get(d["code"], 0),
            "exceeded": drug_exceed.get(d["code"], 0),
        }
        for d in drug_rows
    ]

    # 风险等级分布
    risk_counter = Counter(str(r.get("risk_level") or "normal") for r in rows)
    risk_distribution = [
        {
            "level": lvl,
            "label": C.RISK_LEVELS[lvl]["label"],
            "color": C.RISK_LEVELS[lvl]["color"],
            "count": risk_counter.get(lvl, 0),
        }
        for lvl in ("normal", "watch", "warn", "severe")
    ]

    # 区域 TOP
    region_counter = Counter(str(r.get("origin") or "未知") for r in rows)
    region_rank = [{"name": k, "value": v} for k, v in region_counter.most_common(10)]

    # 品种 TOP
    species_counter = Counter(str(r.get("species") or "未知") for r in rows)
    species_rank = [
        {"name": k, "value": v} for k, v in species_counter.most_common(10)
    ]

    # 主体维度
    subject_counter = Counter(str(r.get("subject_name") or "") for r in rows)
    subject_top = [
        {"name": k, "value": v}
        for k, v in subject_counter.most_common(10)
        if k
    ]

    # 近 30 天检测量
    today = datetime.now().date()
    recent = [
        r
        for r in rows
        if str(r.get("sample_date") or "")[:10]
        and (today - datetime.strptime(str(r["sample_date"])[:10], "%Y-%m-%d").date()).days <= 30
    ]

    return {
        "metrics": {
            "total": total,
            "passed": passed,
            "failed": failed,
            "pass_rate": _pct(passed, total),
            "exceed_rate": _pct(failed, total),
            "subject_count": len(
                {r.get("subject_id") for r in rows if r.get("subject_id")}
            ),
            "recent_30d": len(recent),
            "recent_failed": sum(1 for r in recent if r.get("judgement") == "不合格"),
        },
        "stages": stage_rows,
        "overall_trend": overall_trend,
        "stage_trend": stage_trend,
        "drug_overview": drug_overview,
        "risk_distribution": risk_distribution,
        "region_rank": region_rank,
        "species_rank": species_rank,
        "subject_top": subject_top,
    }

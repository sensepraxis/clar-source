"""业务常量 —— 五个环节的定义、导入模板列、统计口径。

设计要点
--------
需求要求「按苗种、养殖、加工、贮运、市场五个环节**独立**管理检测数据，
每个维度拥有**独立的列表、导入模板和统计口径**」。

于是这里把每个环节的三样东西都显式声明出来，而不是散落在各处的硬编码：

============  ==========================================================
环节 key       含义
============  ==========================================================
seedling      苗种
aquaculture   养殖
processing    加工
storage       贮运
market        市场
============  ==========================================================

- **列表**：宽表共用一张 ``detection_records``，按 ``stage`` 过滤即各环节独立列表；
  但每个环节的**列表列**（``list_fields``）与排序、默认筛选不同。
- **导入模板**：``import_extra_columns`` 决定各环节模板独有的业务列，
  公共列 + 药物列（由字典表驱动）随字典动态变化。
- **统计口径**：``stat_caliber`` 声明该环节「合格率」的分母怎么算、指标怎么定义，
  避免五个环节用同一套口径去算不同时期的数据。
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

# ---------------------------------------------------------------- 环节定义

STAGE_SEEDLING = "seedling"
STAGE_AQUACULTURE = "aquaculture"
STAGE_PROCESSING = "processing"
STAGE_STORAGE = "storage"
STAGE_MARKET = "market"

# 全链条顺序：苗种 → 养殖 → 加工 → 贮运 → 市场
STAGE_ORDER: List[str] = [
    STAGE_SEEDLING,
    STAGE_AQUACULTURE,
    STAGE_PROCESSING,
    STAGE_STORAGE,
    STAGE_MARKET,
]


# 公共列表列（各环节共享的宽表字段）
BASE_LIST_FIELDS: List[Dict[str, Any]] = [
    {"key": "record_no", "label": "检测编号", "width": 160, "sticky": False},
    {"key": "sample_no", "label": "样品编号", "width": 130},
    {"key": "sample_name", "label": "样品名称", "width": 150},
    {"key": "sample_date", "label": "抽样日期", "width": 110},
    {"key": "subject_name", "label": "被抽样单位", "width": 180},
    {"key": "species", "label": "品种", "width": 110},
    {"key": "batch_no", "label": "批次号", "width": 130},
    {"key": "drug_summary", "label": "检测结论", "width": 140},
    {"key": "judgement", "label": "判定", "width": 90},
    {"key": "risk_level", "label": "风险", "width": 90},
    {"key": "detector", "label": "检测机构", "width": 160},
    {"key": "created_at", "label": "录入时间", "width": 150},
]

# 公共导入模板列
BASE_IMPORT_COLUMNS: List[str] = [
    "检测编号",
    "样品编号",
    "样品名称",
    "抽样日期",
    "被抽样单位名称",
    "品种",
    "产地",
    "批次号",
    "数量",
    "数量单位",
    "报告编号",
    "检测机构",
    "备注",
]

# 导入模板里药物列的列名前缀（实际列名 = 前缀 + 药物名称）
IMPORT_DRUG_PREFIX = ""


def _stage(
    key: str,
    label: str,
    short: str,
    color: str,
    description: str,
    list_extra: List[Dict[str, Any]],
    import_extra: List[str],
    caliber: Dict[str, Any],
) -> Dict[str, Any]:
    return {
        "key": key,
        "label": label,
        "short": short,
        "color": color,
        "description": description,
        "list_fields": list_extra,
        "import_extra_columns": import_extra,
        "stat_caliber": caliber,
    }


STAGES: List[Dict[str, Any]] = [
    _stage(
        STAGE_SEEDLING,
        "苗种环节",
        "苗种",
        "#0e9fae",
        "鱼苗、虾苗、蟹苗等水产种苗的出厂 / 投放前药残检测",
        [
            {"key": "seedling_source", "label": "苗种来源", "width": 140},
            {"key": "specification", "label": "规格(万尾/kg)", "width": 120},
            {"key": "fry_batch", "label": "育苗批次", "width": 130},
        ],
        ["苗种来源", "规格(万尾/kg)", "育苗批次"],
        {
            "denominator": "该环节全部有效检测批次（分母 = 检测批次总数）",
            "summary": "以「检测批次」为分母统计批次合格率；禁用药检出率单独统计。",
            "metrics": [
                {"key": "batch_pass_rate", "label": "批次合格率", "unit": "%"},
                {"key": "forbidden_rate", "label": "禁用药检出率", "unit": "%"},
                {"key": "avg_species", "label": "涉及苗种品种数", "unit": "种"},
            ],
        },
    ),
    _stage(
        STAGE_AQUACULTURE,
        "养殖环节",
        "养殖",
        "#0284c7",
        "成鱼养殖阶段的水体、饵料与上市前成鱼检测",
        [
            {"key": "farm_area", "label": "养殖面积(亩)", "width": 120},
            {"key": "culture_mode", "label": "养殖模式", "width": 120},
            {"key": "feed_brand", "label": "饲料品牌", "width": 140},
        ],
        ["养殖面积(亩)", "养殖模式", "饲料品牌", "养殖开始日期"],
        {
            "denominator": "该环节全部有效检测批次（分母 = 检测批次总数）",
            "summary": "养殖环节关注「超标率」与「违规用药线索」，分母同样是批次。",
            "metrics": [
                {"key": "batch_pass_rate", "label": "批次合格率", "unit": "%"},
                {"key": "exceed_rate", "label": "超标批次占比", "unit": "%"},
                {"key": "farmer_count", "label": "涉及养殖主体数", "unit": "家"},
            ],
        },
    ),
    _stage(
        STAGE_PROCESSING,
        "加工环节",
        "加工",
        "#7c5cf0",
        "冰鲜、冻品、熟制等加工制品的原料与成品检测",
        [
            {"key": "process_mode", "label": "加工方式", "width": 120},
            {"key": "process_date", "label": "加工日期", "width": 110},
        ],
        ["加工方式", "加工日期"],
        {
            "denominator": "该环节全部有效检测批次（分母 = 成品批次总数）",
            "summary": "加工环节以「成品批次」为分母，重点看原料残留的加工前衰减效果。",
            "metrics": [
                {"key": "batch_pass_rate", "label": "成品批次合格率", "unit": "%"},
                {"key": "exceed_rate", "label": "成品超标占比", "unit": "%"},
                {"key": "avg_exceed", "label": "平均超标倍数", "unit": "倍"},
            ],
        },
    ),
    _stage(
        STAGE_STORAGE,
        "贮运环节",
        "贮运",
        "#d97706",
        "冷链仓储与运输途中的暂存 / 运输批次检测",
        [
            {"key": "storage_mode", "label": "贮运方式", "width": 120},
            {"key": "duration_hours", "label": "运输时长(h)", "width": 120},
            {"key": "temp_c", "label": "运输温度(℃)", "width": 120},
        ],
        ["贮运方式", "起运日期", "到达日期", "运输时长(h)", "运输温度(℃)"],
        {
            "denominator": "该环节全部有效检测批次（分母 = 在途/仓储批次总数）",
            "summary": "贮运环节以「在途批次」为分母，统计冷链达标率与残留迁移。",
            "metrics": [
                {"key": "batch_pass_rate", "label": "在途批次合格率", "unit": "%"},
                {"key": "cold_chain_rate", "label": "冷链达标率", "unit": "%"},
                {"key": "avg_duration", "label": "平均运输时长", "unit": "h"},
            ],
        },
    ),
    _stage(
        STAGE_MARKET,
        "市场环节",
        "市场",
        "#059669",
        "批发市场、零售市场的流通水产品终端抽检",
        [
            {"key": "sale_form", "label": "销售形态", "width": 110},
            {"key": "channel", "label": "销售渠道", "width": 120},
            {"key": "market_name", "label": "交易市场", "width": 160},
        ],
        ["销售形态", "销售渠道", "交易市场", "零售摊位"],
        {
            "denominator": "该环节全部有效检测批次（分母 = 市场抽检批次总数）",
            "summary": "市场环节以「抽检批次」为分母，是溯源穿透的终点，合格率直接反映上市水产品安全水平。",
            "metrics": [
                {"key": "batch_pass_rate", "label": "市场抽检合格率", "unit": "%"},
                {"key": "forbidden_rate", "label": "禁用药检出率", "unit": "%"},
                {"key": "region_count", "label": "覆盖交易市场数", "unit": "个"},
            ],
        },
    ),
]

STAGE_MAP: Dict[str, Dict[str, Any]] = {s["key"]: s for s in STAGES}


def stage_label(key: str) -> str:
    return STAGE_MAP.get(key, {}).get("label", key)


def stage_color(key: str) -> str:
    return STAGE_MAP.get(key, {}).get("color", "#94a3b8")


def is_valid_stage(key: str) -> bool:
    return key in STAGE_MAP


def stage_index(key: str) -> int:
    try:
        return STAGE_ORDER.index(key)
    except ValueError:
        return len(STAGE_ORDER)


def upstream_of(key: str) -> Optional[str]:
    """返回给定环节的上游环节（苗种没有上游）。"""
    idx = stage_index(key)
    if idx <= 0:
        return None
    return STAGE_ORDER[idx - 1]


def downstream_of(key: str) -> Optional[str]:
    """返回给定环节的下游环节（市场没有下游）。"""
    idx = stage_index(key)
    if idx < 0 or idx >= len(STAGE_ORDER) - 1:
        return None
    return STAGE_ORDER[idx + 1]


# ---------------------------------------------------------------- 风险等级

RISK_LEVELS: Dict[str, Dict[str, Any]] = {
    "normal": {"label": "正常", "tone": "done", "color": "#059669", "order": 0},
    "watch": {"label": "关注", "tone": "info", "color": "#0284c7", "order": 1},
    "warn": {"label": "预警", "tone": "warn", "color": "#d97706", "order": 2},
    "severe": {"label": "严重", "tone": "danger", "color": "#dc2626", "order": 3},
}

JUDGEMENTS = ("合格", "不合格", "未判定")

ALERT_LEVELS = {
    "severe": {"label": "严重", "color": "#dc2626"},
    "warn": {"label": "预警", "color": "#d97706"},
    "watch": {"label": "关注", "color": "#0284c7"},
}


# ---------------------------------------------------------------- 主体类型

SUBJECT_TYPES = [
    "苗种供应商",
    "养殖户",
    "养殖基地",
    "加工企业",
    "仓储物流",
    "批发商",
    "零售商",
    "交易市场",
]

# 主体类型 → 归属环节（用于统计与溯源展示）
SUBJECT_TYPE_STAGE: Dict[str, str] = {
    "苗种供应商": STAGE_SEEDLING,
    "养殖户": STAGE_AQUACULTURE,
    "养殖基地": STAGE_AQUACULTURE,
    "加工企业": STAGE_PROCESSING,
    "仓储物流": STAGE_STORAGE,
    "批发商": STAGE_STORAGE,
    "零售商": STAGE_MARKET,
    "交易市场": STAGE_MARKET,
}


# ---------------------------------------------------------------- 关联规则

# 默认可用的关联规则字段（供规则配置页勾选）
LINK_MATCH_FIELDS: List[Dict[str, str]] = [
    {"key": "sample_name", "label": "样品名称"},
    {"key": "sample_date", "label": "抽样日期"},
    {"key": "subject_name", "label": "被抽样单位名称"},
    {"key": "species", "label": "品种"},
    {"key": "batch_no", "label": "批次号"},
    {"key": "origin", "label": "产地"},
    {"key": "quantity", "label": "数量"},
]

LINK_ACTIONS = {
    "create": "建立关联",
    "confirm": "确认关联",
    "reject": "驳回关联",
    "unlink": "解除关联",
    "auto_match": "自动匹配",
}

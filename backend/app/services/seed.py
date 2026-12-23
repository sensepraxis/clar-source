"""演示数据播种 —— 生成一条可演示的全链条样例。

生成逻辑
--------
以若干条「**流通链**」为单位：每条链从苗种到市场各有 3~5 个环节的检测记录，
链条内各环节共享样品名称 / 抽样日期 / 被抽样单位，符合默认关联规则，
因此**自动匹配**能产出候选、管理员确认后就能演示逆向追踪。

数据里有意识地埋入：
- 若干**禁用药检出**（孔雀石绿 / 氯霉素 / 硝基呋喃类）→ 严重预警；
- 若干**常规药物超标**（恩诺沙星 / 土霉素 / 四环素）→ 预警；
- 若干**接近限量** → 关注；
- 大量**合格**记录 → 让合格率图表好看。

播种只在数据库为空时执行，避免覆盖真实数据。
"""
from __future__ import annotations

import random
import sqlite3
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from app.core.logger import get_logger
from app.services import constants as C
from app.services.db import dumps, tx
from app.services.drugs import enabled_drugs, judge_results
from app.services.records import _extra_column_map, _resolve_subject

logger = get_logger(__name__)

SEED_FLAG_KEY = "demo_seeded"

# ---------------------------------------------------------------- 基础素材

REGIONS = [
    ("福建宁德", "霞浦"),
    ("广东珠海", "斗门"),
    ("浙江杭州", "萧山"),
    ("江苏连云港", "赣榆"),
    ("山东烟台", "蓬莱"),
    ("辽宁大连", "庄河"),
    ("湖北武汉", "洪湖"),
    ("海南三亚", "崖州"),
]

SPECIES_POOL = [
    ("大黄鱼", "海水养殖"),
    ("南美白对虾", "海水养殖"),
    ("大闸蟹", "淡水养殖"),
    ("鲈鱼", "海水养殖"),
    ("罗非鱼", "淡水养殖"),
    ("鳗鲡", "海水养殖"),
    ("河鲀", "海水养殖"),
    ("青虾", "淡水养殖"),
    ("半滑舌鳎", "海水养殖"),
    ("加州鲈", "淡水养殖"),
]

SAMPLE_NAMES = {
    "大黄鱼": ["大黄鱼(鲜)", "大黄鱼(冰鲜)"],
    "南美白对虾": ["南美白对虾(活)", "南美白对虾(冻)"],
    "大闸蟹": ["中华绒螯蟹(活)", "中华绒螯蟹(固)"],
    "鲈鱼": ["花鲈(鲜)", "花鲈(活)"],
    "罗非鱼": ["罗非鱼(鲜)", "罗非鱼(冰鲜)"],
    "鳗鲡": ["日本鳗鲡(活)", "日本鳗鲡(冻)"],
    "河鲀": ["红鳍东方鲀(鲜)"],
    "青虾": ["凡纳滨对虾(活)", "青虾(活)"],
    "半滑舌鳎": ["半滑舌鳎(鲜)"],
    "加州鲈": ["加州鲈(活)", "加州鲈(鲜)"],
}

CHAIN_NAMES = ["宁德大黄鱼全链条", "珠海对虾全链条", "洪湖蟹全链条", "青岛海参全链条"]

DETECTORS = [
    "国家水生生物质量监督检验中心",
    "省水产养殖质量安全检测中心",
    "市农产品质量安全检测中心",
    "CMA 资质第三方检测机构",
]

STAGE_SUBJECTS = {
    C.STAGE_SEEDLING: "苗种供应商",
    C.STAGE_AQUACULTURE: "养殖户",
    C.STAGE_PROCESSING: "加工企业",
    C.STAGE_STORAGE: "仓储物流",
    C.STAGE_MARKET: "零售商",
}

# ---------------------------------------------------------------- 生成器


def _rand_results(
    rng: random.Random, drugs: List[Dict[str, Any]], profile: str
) -> Dict[str, Any]:
    """按画像生成药物检测结果。

    profile:
      - ``clean``   —— 全部合格
      - ``watch``   —— 有参数接近限量
      - ``exceed``  —— 有常规药物超标
      - ``forbidden``—— 检出禁用药
    """
    results: Dict[str, Any] = {}
    for d in drugs:
        code = d["code"]
        forbidden = bool(d["is_forbidden"])
        limit = d.get("limit_value")

        if forbidden:
            hit = profile == "forbidden" and rng.random() < 0.55
            if hit:
                results[code] = {"value": round(rng.uniform(0.5, 18.0), 2), "nd": False}
            else:
                results[code] = {"value": None, "nd": True}
            continue

        if limit in (None, ""):
            results[code] = {"value": None, "nd": True}
            continue

        limit = float(limit)
        r = rng.random()
        if profile == "clean":
            value = limit * rng.uniform(0.0, 0.55)
        elif profile == "watch":
            value = limit * rng.uniform(0.82, 0.99) if r < 0.4 else limit * rng.uniform(0.0, 0.6)
        elif profile == "exceed":
            value = limit * rng.uniform(1.05, 1.9) if r < 0.4 else limit * rng.uniform(0.0, 0.6)
        else:  # forbidden 画像里常规药物也偏干净
            value = limit * rng.uniform(0.0, 0.5)

        if value <= 0.01:
            results[code] = {"value": None, "nd": True}
        else:
            results[code] = {"value": round(value, 2), "nd": False}
    return results


def _auto_no(stage: str, rng: random.Random, seq: int) -> str:
    prefix = {
        C.STAGE_SEEDLING: "MZ",
        C.STAGE_AQUACULTURE: "YZ",
        C.STAGE_PROCESSING: "JG",
        C.STAGE_STORAGE: "ZY",
        C.STAGE_MARKET: "SC",
    }.get(stage, "CY")
    return f"{prefix}{datetime.now().strftime('%Y%m%d')}{seq:03d}"


def _subject_name(stage: str, chain: str, species: str, rng: random.Random) -> str:
    city = chain.replace("全链条", "")
    suffix = {
        C.STAGE_SEEDLING: "苗种场",
        C.STAGE_AQUACULTURE: "养殖基地",
        C.STAGE_PROCESSING: "水产品加工有限公司",
        C.STAGE_STORAGE: "冷链物流有限公司",
        C.STAGE_MARKET: "水产批发市场档口",
    }.get(stage, "经营主体")
    return f"{city}{species}养殖{suffix}"


def reset_demo_data(c: sqlite3.Connection) -> None:
    """清空演示数据（检测记录 / 主体 / 关联 / 关联日志 / 预警）。

    药品字典、关联规则、用户等基础配置不受影响。
    """
    for table in (
        "alerts",
        "trace_logs",
        "trace_links",
        "detection_records",
        "subjects",
    ):
        c.execute(f"DELETE FROM {table}")
    c.execute("DELETE FROM sqlite_sequence WHERE name IN"
              " ('alerts','trace_logs','trace_links','detection_records','subjects')")


def seed_demo_data(force: bool = False) -> Dict[str, int]:
    """生成演示数据。返回各表写入条数。"""
    rng = random.Random(20261222)
    counts = {"records": 0, "subjects": 0, "links": 0, "alerts": 0}

    with tx() as c:
        existing = c.execute("SELECT COUNT(*) FROM detection_records").fetchone()[0]
        if existing and not force:
            logger.info("已有检测数据，跳过演示数据播种")
            return counts
        if force and existing:
            logger.info("重置演示数据并重新播种")
            reset_demo_data(c)

        drugs = enabled_drugs(c)
        if not drugs:
            logger.warning("药品字典为空，跳过演示数据播种")
            return counts

        now = datetime.now()
        seq_counter = {"n": 0}
        chain_records: List[Tuple[str, str, str, List[int]]] = []  # chain, sample_name, date, ids
        # 交接样：一体化企业（同一主体跨环节）+ 同名同日抽样 → 可命中默认关联规则
        handover_pairs: List[Tuple[int, int]] = []  # (from_record_id, to_record_id)

        # ── 1. 主体档案
        subject_ids: Dict[str, int] = {}

        def ensure_subject(
            name: str, subject_type: str, chain: str, role: str, region: str
        ) -> int:
            """确保主体存在并返回 id（同名复用）。"""
            if name in subject_ids:
                return subject_ids[name]
            t = now - timedelta(days=rng.randint(30, 200))
            cur = c.execute(
                """
                INSERT INTO subjects
                    (name, subject_type, credit_code, region, address, contact,
                     phone, chain_name, chain_role, remark, created_at, updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                (
                    name,
                    subject_type,
                    f"91{rng.randint(10**15, 10**16 - 1)}",
                    region,
                    f"{region[1]}县某某产业园 {rng.randint(1, 200)} 号",
                    rng.choice(["陈志远", "林建华", "王美玲", "张伟"]),
                    f"1{rng.randint(3, 9)}{rng.randint(0, 9)}"
                    f"{rng.randint(10000000, 99999999)}",
                    chain,
                    role,
                    "",
                    t.isoformat(timespec="seconds"),
                    t.isoformat(timespec="seconds"),
                ),
            )
            subject_ids[name] = int(cur.lastrowid)
            counts["subjects"] += 1
            return subject_ids[name]

        for chain in CHAIN_NAMES:
            for stage in C.STAGE_ORDER:
                species = rng.choice(SPECIES_POOL)[0]
                name = _subject_name(stage, chain, species, rng)
                region = rng.choice(REGIONS)
                ensure_subject(
                    name,
                    STAGE_SUBJECTS[stage],
                    chain,
                    C.STAGE_MAP[stage]["short"],
                    region[0],
                )

        # ── 2. 检测数据
        for chain in CHAIN_NAMES:
            species = rng.choice(SPECIES_POOL)[0]
            sample_name = rng.choice(SAMPLE_NAMES[species])
            region = rng.choice(REGIONS)

            # 每条链的环节数（不一定覆盖全部 5 环 —— 需求说「不强制补全」）
            stage_seq = list(C.STAGE_ORDER)
            if rng.random() < 0.35:
                stage_seq = rng.sample(stage_seq, k=rng.randint(3, 4))
                stage_seq.sort(key=C.STAGE_ORDER.index)

            # 抽样日期沿链条单调推进（苗种 → 养殖 → 加工 → 贮运 → 市场），
            # 间隔随机但保证后一环节不早于前一环节，贴近真实生产流通时序。
            intervals = [rng.randint(2, 18) for _ in range(len(stage_seq))]
            chain_start = now - timedelta(days=rng.randint(60, 150))
            chain_dates: List[str] = []
            cursor_date = chain_start
            for gap in intervals:
                cursor_date = cursor_date + timedelta(days=gap)
                if cursor_date > now:
                    cursor_date = now
                chain_dates.append(cursor_date.strftime("%Y-%m-%d"))

            for stage, sample_date in zip(stage_seq, chain_dates):
                # 画像：越靠下游越容易出超标（残留累积）
                base_roll = rng.random()
                if base_roll < 0.62:
                    profile = "clean"
                elif base_roll < 0.82:
                    profile = "watch"
                elif base_roll < 0.95:
                    profile = "exceed"
                else:
                    profile = "forbidden"

                results = _rand_results(rng, drugs, profile)
                verdict = judge_results(results, {d["code"]: d for d in drugs})

                subject_name = _subject_name(stage, chain, species, rng)
                subject_id = subject_ids.get(subject_name)
                if subject_id is None:
                    subject_id = _resolve_subject(c, subject_name, STAGE_SUBJECTS[stage])

                seq_counter["n"] += 1
                record_no = _auto_no(stage, rng, seq_counter["n"])

                quantity = round(rng.uniform(5, 200), 1)
                extras = _stage_extras(stage, rng, species)

                cols = {
                    "record_no": record_no,
                    "stage": stage,
                    "sample_no": f"YP{stage_seq.index(stage) + 1}{sample_date.replace('-', '')}",
                    "sample_name": sample_name,
                    "sample_date": sample_date,
                    "subject_id": subject_id,
                    "species": species,
                    "origin": region[0],
                    "batch_no": f"B{sample_date.replace('-', '')}-{chain[:2]}",
                    "quantity": quantity,
                    "quantity_unit": "kg",
                    "drug_results": dumps(results),
                    "judgement": verdict["judgement"],
                    "risk_level": verdict["risk_level"],
                    "exceed_items": dumps(verdict["exceed_items"]),
                    "report_no": f"BG{now.year}{rng.randint(10000, 99999)}",
                    "detector": rng.choice(DETECTORS),
                    "remark": "",
                    "created_by": "system",
                    "created_at": now.isoformat(timespec="seconds"),
                    "updated_at": now.isoformat(timespec="seconds"),
                }
                for label, col in _extra_column_map(stage).items():
                    cols[col] = extras.get(label, "")

                names = list(cols.keys())
                cur = c.execute(
                    f"INSERT INTO detection_records ({', '.join(names)})"
                    f" VALUES ({', '.join('?' for _ in names)})",
                    [cols[n] for n in names],
                )
                chain_records.append((chain, sample_name, sample_date, [int(cur.lastrowid)]))
                counts["records"] += 1

        # ── 2b. 一体化企业「交接抽检」样
        #
        # 现实场景：同一主体自养自加工 / 自运自销，交接当天抽样，
        # 于是「样品名称 + 抽样日期 + 被抽样单位名称」三者全等，
        # 正好命中默认关联规则 —— 系统据此产出**候选**，等管理员确认。
        for chain in CHAIN_NAMES:
            species = rng.choice(SPECIES_POOL)[0]
            sample_name = rng.choice(SAMPLE_NAMES[species])
            region = rng.choice(REGIONS)
            # 一体化主体的统一名称（不再按环节加后缀）
            corp = f"{region[0]}{species}一体化水产有限公司"
            subject_id = ensure_subject(
                corp, STAGE_SUBJECTS[C.STAGE_AQUACULTURE], chain, "一体化", region[0]
            )
            handoff_date = (now - timedelta(days=rng.randint(10, 120))).strftime("%Y-%m-%d")
            # 交接环节对：养殖 → 加工 → 贮运 → 市场
            pairs = [
                (C.STAGE_AQUACULTURE, C.STAGE_PROCESSING),
                (C.STAGE_PROCESSING, C.STAGE_STORAGE),
                (C.STAGE_STORAGE, C.STAGE_MARKET),
            ]
            for from_stage, to_stage in pairs:
                pair_ids: List[int] = []
                for stage in (from_stage, to_stage):
                    roll = rng.random()
                    profile = (
                        "clean" if roll < 0.7
                        else "watch" if roll < 0.87
                        else "exceed" if roll < 0.97
                        else "forbidden"
                    )
                    results = _rand_results(rng, drugs, profile)
                    verdict = judge_results(results, {d["code"]: d for d in drugs})
                    seq_counter["n"] += 1
                    record_no = _auto_no(stage, rng, seq_counter["n"])
                    extras = _stage_extras(stage, rng, species)
                    cols = {
                        "record_no": record_no,
                        "stage": stage,
                        "sample_no": f"YP{rng.randint(1, 9)}{handoff_date.replace('-', '')}",
                        "sample_name": sample_name,
                        "sample_date": handoff_date,
                        "subject_id": subject_id,
                        "species": species,
                        "origin": region[0],
                        "batch_no": f"B{handoff_date.replace('-', '')}-{chain[:2]}",
                        "quantity": round(rng.uniform(20, 300), 1),
                        "quantity_unit": "kg",
                        "drug_results": dumps(results),
                        "judgement": verdict["judgement"],
                        "risk_level": verdict["risk_level"],
                        "exceed_items": dumps(verdict["exceed_items"]),
                        "report_no": f"BG{now.year}{rng.randint(10000, 99999)}",
                        "detector": rng.choice(DETECTORS),
                        "remark": "交接抽检（一体化企业自检）",
                        "created_by": "system",
                        "created_at": now.isoformat(timespec="seconds"),
                        "updated_at": now.isoformat(timespec="seconds"),
                    }
                    for label, col in _extra_column_map(stage).items():
                        cols[col] = extras.get(label, "")
                    names = list(cols.keys())
                    cur = c.execute(
                        f"INSERT INTO detection_records ({', '.join(names)})"
                        f" VALUES ({', '.join('?' for _ in names)})",
                        [cols[n] for n in names],
                    )
                    pair_ids.append(int(cur.lastrowid))
                    counts["records"] += 1
                handover_pairs.append((pair_ids[0], pair_ids[1]))

        # ── 3. 额外散点数据（让统计图更丰满）
        for _ in range(120):
            stage = rng.choice(C.STAGE_ORDER)
            species = rng.choice(SPECIES_POOL)[0]
            sample_name = rng.choice(SAMPLE_NAMES[species])
            region = rng.choice(REGIONS)
            sample_date = (now - timedelta(days=rng.randint(0, 180))).strftime("%Y-%m-%d")
            roll = rng.random()
            profile = (
                "clean"
                if roll < 0.7
                else "watch"
                if roll < 0.85
                else "exceed"
                if roll < 0.95
                else "forbidden"
            )
            results = _rand_results(rng, drugs, profile)
            verdict = judge_results(results, {d["code"]: d for d in drugs})
            subject_name = f"{region[1]}{species}养殖基地"
            subject_id = _resolve_subject(c, subject_name, STAGE_SUBJECTS[stage])
            # 散点主体是按名称自动创建的，这里补齐区域档案，
            # 否则主体目录里会满屏「未填写区域」。
            if subject_id:
                c.execute(
                    """
                    UPDATE subjects
                    SET region = COALESCE(NULLIF(region, ''), ?),
                        address = COALESCE(NULLIF(address, ''), ?)
                    WHERE id = ?
                    """,
                    (
                        region[0],
                        f"{region[1]}县某某产业园 {rng.randint(1, 200)} 号",
                        subject_id,
                    ),
                )
            seq_counter["n"] += 1
            record_no = _auto_no(stage, rng, seq_counter["n"])
            extras = _stage_extras(stage, rng, species)
            cols = {
                "record_no": record_no,
                "stage": stage,
                "sample_no": f"YP{sample_date.replace('-', '')}{rng.randint(100, 999)}",
                "sample_name": sample_name,
                "sample_date": sample_date,
                "subject_id": subject_id,
                "species": species,
                "origin": region[0],
                "batch_no": f"B{sample_date.replace('-', '')}{rng.randint(10, 99)}",
                "quantity": round(rng.uniform(5, 300), 1),
                "quantity_unit": "kg",
                "drug_results": dumps(results),
                "judgement": verdict["judgement"],
                "risk_level": verdict["risk_level"],
                "exceed_items": dumps(verdict["exceed_items"]),
                "report_no": f"BG{now.year}{rng.randint(10000, 99999)}",
                "detector": rng.choice(DETECTORS),
                "remark": "",
                "created_by": "system",
                "created_at": now.isoformat(timespec="seconds"),
                "updated_at": now.isoformat(timespec="seconds"),
            }
            for label, col in _extra_column_map(stage).items():
                cols[col] = extras.get(label, "")
            names = list(cols.keys())
            c.execute(
                f"INSERT INTO detection_records ({', '.join(names)})"
                f" VALUES ({', '.join('?' for _ in names)})",
                [cols[n] for n in names],
            )
            counts["records"] += 1

        # ── 4. 关联：把同一条链的相邻环节连起来（模拟管理员已确认）
        by_chain: Dict[str, List[Tuple[str, int]]] = {}
        for chain, sample_name, sample_date, ids in chain_records:
            by_chain.setdefault(chain, []).append((sample_date, ids[0]))

        for chain, items in by_chain.items():
            items.sort(key=lambda x: x[0])
            # 按抽样日期相近的记录连边
            for i in range(len(items) - 1):
                if items[i][1] == items[i + 1][1]:
                    continue
                cur = c.execute(
                    """
                    INSERT INTO trace_links
                        (rule_id, from_record_id, to_record_id, status, match_score,
                         matched_fields, note, confirmed_by, confirmed_at, created_at)
                    VALUES (NULL, ?, ?, 'confirmed', 1.0, ?, ?, 'admin', ?, ?)
                    """,
                    (
                        items[i][1],
                        items[i + 1][1],
                        dumps(["sample_name", "sample_date"]),
                        "演示数据自动关联",
                        now.isoformat(timespec="seconds"),
                        now.isoformat(timespec="seconds"),
                    ),
                )
                link_id = int(cur.lastrowid)
                counts["links"] += 1
                c.execute(
                    """
                    INSERT INTO trace_logs
                        (action, link_id, from_record_id, to_record_id, from_stage,
                         to_stage, operator, detail, created_at)
                    VALUES ('auto_match', ?, ?, ?, '', '', 'system', ?, ?)
                    """,
                    (
                        link_id,
                        items[i][1],
                        items[i + 1][1],
                        "演示数据自动匹配并建立关联",
                        now.isoformat(timespec="seconds"),
                    ),
                )

        # ── 5. 预警工单：对播种的检测数据做一次全量扫描
        #
        # 交接样（2b 段）的记录**不预先建链**——它们只是让默认关联规则
        # 能匹配上的数据。真正的「候选 → 管理员确认 → 建链」留给用户走一遍，
        # 这正是需求要的可选溯源流程。
        from app.services import alerts as alerts_svc

        counts["alerts"] = alerts_svc.rescan_all(c)

    logger.info(
        "演示数据播种完成：检测记录 %d 条，主体 %d 家，关联 %d 条，预警 %d 条",
        counts["records"],
        counts["subjects"],
        counts["links"],
        counts["alerts"],
    )
    return counts


def _stage_extras(stage: str, rng: random.Random, species: str) -> Dict[str, Any]:
    """生成环节特有字段的示例值。"""
    if stage == C.STAGE_SEEDLING:
        return {
            "苗种来源": rng.choice(["自繁自育", "外购苗种", "野生捕捞驯化"]),
            "规格(万尾/kg)": round(rng.uniform(0.5, 12.0), 2),
            "育苗批次": f"MY{rng.randint(10000, 99999)}",
        }
    if stage == C.STAGE_AQUACULTURE:
        return {
            "养殖面积(亩)": round(rng.uniform(20, 800), 1),
            "养殖模式": rng.choice(["池塘养殖", "网箱养殖", "大水面养殖", "工厂化养殖"]),
            "饲料品牌": rng.choice(["海大", "通威", "粤海", "恒兴", "大北农"]),
            "养殖开始日期": (
                datetime.now() - timedelta(days=rng.randint(120, 500))
            ).strftime("%Y-%m-%d"),
        }
    if stage == C.STAGE_PROCESSING:
        return {
            "加工方式": rng.choice(["冰鲜加工", "冷冻加工", "熟制加工", "去脏加工"]),
            "加工日期": (datetime.now() - timedelta(days=rng.randint(1, 90))).strftime("%Y-%m-%d"),
        }
    if stage == C.STAGE_STORAGE:
        return {
            "贮运方式": rng.choice(["冷链运输", "冷藏暂存", "常温运输"]),
            "起运日期": (datetime.now() - timedelta(days=rng.randint(1, 60))).strftime("%Y-%m-%d"),
            "到达日期": (datetime.now() - timedelta(days=rng.randint(0, 59))).strftime("%Y-%m-%d"),
            "运输时长(h)": round(rng.uniform(4, 72), 1),
            "运输温度(℃)": round(rng.uniform(-2, 12), 1),
        }
    return {
        "销售形态": rng.choice(["活体", "冰鲜", "冷冻", "鲜活"]),
        "销售渠道": rng.choice(["农贸市场", "商超", "电商", "社区直供"]),
        "交易市场": rng.choice(
            ["霞浦海鲜批发市场", "斗门白蕉海鲜市场", "杭州农副产品物流中心"]
        ),
        "零售摊位": f"{rng.randint(1, 200)} 号摊",
    }

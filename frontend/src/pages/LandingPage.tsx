/**
 * 产品首页（营销落地页）—— 路由 `/`，无需登录。
 *
 * 设计要点：
 *   - **白底浅色**：#ffffff / #f7f9fc，与工作台的设计 token 同源；
 *   - **冷青 + 电紫双主色**：品牌识别，比单色更有科技感；
 *   - **内容重心**：五环节全链条数据管理 + 字典驱动的药残监测 + 智能预警 +
 *     逆向溯源 —— 四件事都是主菜；
 *   - 结构：Hero → 核心能力 → 全链条演示 → 溯源演示 → 页脚 CTA。
 */
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Waves,
  ShieldCheck,
  TriangleAlert,
  GitBranch,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  CheckCircle2,
  FlaskConical,
  Sparkles,
  Eye,
  ArrowLeftRight,
  Fish,
  Boxes,
} from "lucide-react";

import { BrandMark } from "@/components/BrandMark";

// ─── 品牌 ────────────────────────────────────────────────────────────────────
const BRAND = {
  nameCn: "澄源",
  name: "ChengYuan",
  tagline: "让每一滴水的残留都看得见",
};

const HERO_LINES = ["药残数据收进来", "风险与源头找出来"] as const;

// ─── 核心能力 ────────────────────────────────────────────────────────────────
interface Capability {
  icon: typeof Waves;
  title: string;
  desc: string;
  badge?: string;
}

const CAPABILITIES: Capability[] = [
  {
    icon: Boxes,
    title: "五环节各自成表",
    desc: "苗种、养殖、加工、贮运、市场各自独立管理 —— 独立列表、独立导入模板、独立统计口径，数据不混、算法不糊。",
    badge: "全链条",
  },
  {
    icon: Database,
    title: "字典表驱动宽表",
    desc: "孔雀石绿、氯霉素、地西泮、硝基呋喃类、恩诺沙星……参数全部收在字典表里，新增药物即新增一列，模板与判定同步生效。",
    badge: "可扩展",
  },
  {
    icon: TriangleAlert,
    title: "超标自动预警",
    desc: "禁用药检出即刻判严，超限按倍数分级，接近限量也会提醒 —— 预警工单生成、处置、留痕，不靠人眼扫表。",
    badge: "智能化",
  },
  {
    icon: GitBranch,
    title: "可逆向追溯源头",
    desc: "从市场端一路回溯到苗种端，链上每个环节的检测结果都标出来；关联由管理员确认，可随时解除并留日志。",
    badge: "可追溯",
  },
  {
    icon: FileSpreadsheet,
    title: "模板即契约",
    desc: "每个环节一张专属导入模板，列结构跟着字典实时变；未检出、标准值、限量依据都写在表里，不靠口头约定。",
    badge: "标准化",
  },
  {
    icon: LayoutDashboard,
    title: "一屏看清全链条",
    desc: "合格率走势、环节对比、参数检出排行、区域分布、风险构成 —— 所有口径与图表一一对应，结论可复算。",
    badge: "可视化",
  },
];

// ─── 全链条演示数据 ──────────────────────────────────────────────────────────
const CHAIN_STAGES = [
  { key: "seedling", label: "苗种", color: "#0e9fae", sample: "大黄鱼苗" },
  { key: "aquaculture", label: "养殖", color: "#0284c7", sample: "成鱼出塘" },
  { key: "processing", label: "加工", color: "#7c5cf0", sample: "冰鲜加工" },
  { key: "storage", label: "贮运", color: "#d97706", sample: "冷链运输" },
  { key: "market", label: "市场", color: "#059669", sample: "批发市场抽检" },
];

const CHAIN_CASE = {
  sample: "大黄鱼(鲜)",
  batch: "B20261108-ND",
  subject: "宁德大黄鱼养殖基地",
  rows: [
    { stage: "苗种", result: "合格", risk: "正常", color: "#059669", drugs: "孔雀石绿 未检出" },
    { stage: "养殖", result: "合格", risk: "正常", color: "#059669", drugs: "恩诺沙星 42 μg/kg" },
    { stage: "加工", result: "不合格", risk: "预警", color: "#d97706", drugs: "恩诺沙星 138 μg/kg" },
    { stage: "贮运", result: "不合格", risk: "严重", color: "#dc2626", drugs: "氯霉素 3.2 μg/kg" },
    { stage: "市场", result: "不合格", risk: "严重", color: "#dc2626", drugs: "孔雀石绿 5.4 μg/kg" },
  ],
  verdict:
    "终端市场检出禁用药 —— 沿链路回溯，残留首次出现在「贮运」环节，" +
    "上游苗种与养殖均判定合格，溯源结论指向贮运环节的用药或交叉污染。",
};

const PIPELINE = [
  {
    icon: FileSpreadsheet,
    title: "① 分环节导入",
    desc: "五张独立模板，各有各的表头与业务字段；下载即得，填完即导。",
  },
  {
    icon: FlaskConical,
    title: "② 字典化判定",
    desc: "按参数限量与禁用药标记自动判定，输出合格率与风险等级。",
  },
  {
    icon: Sparkles,
    title: "③ 自动预警",
    desc: "禁用药、超标、临限三级预警生成工单，等管理员处置。",
  },
  {
    icon: Eye,
    title: "④ 溯源穿透",
    desc: "从市场端逆向回溯苗种端，标注每个环节的检测结果。",
  },
];

const TRACE_POINTS = [
  {
    title: "不强制补全",
    desc: "不是每一批都要求全链条数据。系统允许「只录苗种」或「只录市场」，缺环不影响已有数据。",
  },
  {
    title: "规则可配",
    desc: "样品名称 + 抽样日期 + 被抽样单位名称 —— 哪些字段参与匹配、全部相等还是任一相等，由管理员定。",
  },
  {
    title: "确认后生效",
    desc: "系统只产出候选关联，管理员确认后才串成数据链；不确定就不关联，绝不自动画错链。",
  },
  {
    title: "可解可查",
    desc: "关联可以解除，解除与确认都写入日志，谁在什么时候动过哪条链，事后查得到。",
  },
];

const SCOPE_CLASS = "lp-scope";

export default function LandingPage() {
  return (
    <div className={`${SCOPE_CLASS} min-h-screen bg-[var(--lp-bg)] text-[var(--lp-fg)]`}>
      <div aria-hidden className="lp-backdrop" />

      {/* ── Hero ── */}
      <section className="relative mx-auto max-w-6xl px-6 pt-20 pb-16 sm:pt-28 sm:pb-24">
        <div className="lp-hero-glow" aria-hidden />

        <div className="relative grid items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div className="relative max-w-2xl lg:max-w-none">
            <div className="lp-pill">
              <span className="lp-pill-dot" />
              苗种 · 养殖 · 加工 · 贮运 · 市场 全链条药残监测
            </div>

            <h1 className="mt-7 text-[34px] font-bold leading-[1.15] tracking-tight sm:text-[46px] lg:text-[52px]">
              <span className="block">{HERO_LINES[0]}</span>
              <span className="lp-gradient-text block">{HERO_LINES[1]}</span>
            </h1>

            <p className="mt-6 max-w-2xl text-[16px] leading-relaxed text-[var(--lp-fg-dim)] sm:text-[17px]">
              澄源把苗种到市场的检测数据收进同一套系统：每个环节独立成表、
              参数由字典统一管理、超标与禁用药自动预警，
              再把市场端的问题一路回溯到苗种端 —— 找出源头，而不是只报结果。
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link
                to="/login"
                className="group inline-flex h-12 items-center gap-2 rounded-full bg-[var(--lp-c1)] px-7 text-[15px] font-medium text-white shadow-[0_8px_20px_-6px] shadow-[var(--lp-c1)]/45 transition-transform hover:scale-[1.02]"
              >
                进入工作台
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <a
                href="#chain"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-[var(--lp-line-strong)] px-7 text-[15px] text-[var(--lp-fg-dim)] transition-colors hover:border-[var(--lp-c1)] hover:text-[var(--lp-fg)]"
              >
                看看全链条怎么查
              </a>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-3 text-[13px] text-[var(--lp-fg-dim)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--lp-c1)]" />
                字典驱动，药物项目随时扩展
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--lp-c1)]" />
                关联可逆，解除有日志
              </span>
            </div>
          </div>

          <div className="relative">
            <ChainIllustration />
          </div>
        </div>
      </section>

      {/* ── 核心能力 ── */}
      <section
        id="capability"
        className="relative mx-auto max-w-6xl scroll-mt-20 px-6 py-20"
      >
        <SectionHeading
          eyebrow="核心能力"
          title="监测数据这件事，要的是闭环"
        />
        <p className="mx-auto mt-4 max-w-2xl text-center text-[15px] leading-relaxed text-[var(--lp-fg-dim)]">
          收进来只是开始。
          <span className="text-[var(--lp-fg)]">
            真正有用的是：自动判定、自动预警、再把问题追到源头。
          </span>
        </p>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((c) => {
            const Icon = c.icon;
            return (
              <article
                key={c.title}
                className="lp-card group relative overflow-hidden rounded-2xl border border-[var(--lp-line)] p-6 transition-colors hover:border-[var(--lp-line-strong)]"
              >
                {c.badge && (
                  <span className="lp-badge absolute right-5 top-5 rounded-full px-2.5 py-1 text-[11px]">
                    {c.badge}
                  </span>
                )}
                <span className="lp-icon">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 text-[16px] font-semibold">{c.title}</h3>
                <p className="mt-2.5 text-[14px] leading-relaxed text-[var(--lp-fg-dim)]">
                  {c.desc}
                </p>
                <span className="lp-card-line" aria-hidden />
              </article>
            );
          })}
        </div>
      </section>

      {/* ── 全链条演示 ── */}
      <section
        id="chain"
        className="relative mx-auto max-w-6xl scroll-mt-20 px-6 py-20"
      >
        <SectionHeading eyebrow="全链条管理" title="五个环节，五套独立的数据管理" />

        <p className="mx-auto mt-4 max-w-2xl text-center text-[15px] leading-relaxed text-[var(--lp-fg-dim)]">
          苗种看的是批次合格率，市场看的是抽检合格率，贮运看的是冷链达标率 ——
          <span className="text-[var(--lp-fg)]">
            口径不同，系统就分开算，不拿一套算法糊五个环节。
          </span>
        </p>

        <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {CHAIN_STAGES.map((s, i) => (
            <div
              key={s.key}
              className="lp-card relative rounded-2xl border border-[var(--lp-line)] p-5"
            >
              <div className="flex items-center justify-between">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-[13px] font-semibold"
                  style={{
                    background: `color-mix(in oklch, ${s.color} 16%, transparent)`,
                    color: s.color,
                  }}
                >
                  {i + 1}
                </span>
                <span className="text-[11px] tracking-[0.16em] text-[var(--lp-fg-dim)]">
                  STAGE 0{i + 1}
                </span>
              </div>
              <h3 className="mt-4 text-[15px] font-semibold">{s.label}环节</h3>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--lp-fg-dim)]">
                {s.sample}
              </p>
            </div>
          ))}
        </div>

        {/* 样例链路 */}
        <div className="lp-card mt-4 rounded-2xl border border-[var(--lp-line)] p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-[16px] font-semibold">一条样例链路</h3>
              <p className="mt-1.5 text-[13px] text-[var(--lp-fg-dim)]">
                样品「{CHAIN_CASE.sample}」· 批次 {CHAIN_CASE.batch} ·{" "}
                {CHAIN_CASE.subject}
              </p>
            </div>
            <span className="lp-badge rounded-full px-3 py-1 text-[11.5px]">
              逆向追踪结果
            </span>
          </div>

          <div className="mt-6 space-y-2">
            {CHAIN_CASE.rows.map((row, i) => (
              <div
                key={row.stage}
                className="lp-cite flex flex-wrap items-center gap-3 rounded-xl px-4 py-3"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: row.color }}
                />
                <span className="w-12 shrink-0 text-[13px] font-medium">
                  {row.stage}
                </span>
                <span className="min-w-[8rem] flex-1 truncate font-mono text-[12px] text-[var(--lp-fg-dim)]">
                  {row.drugs}
                </span>
                <span
                  className="shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px]"
                  style={{
                    color: row.color,
                    background: `color-mix(in oklch, ${row.color} 14%, transparent)`,
                    border: `1px solid color-mix(in oklch, ${row.color} 32%, transparent)`,
                  }}
                >
                  {row.result}
                </span>
                <span className="w-10 shrink-0 text-right text-[11.5px] text-[var(--lp-fg-dim)]">
                  {row.risk}
                </span>
                {i < CHAIN_CASE.rows.length - 1 && (
                  <ArrowLeftRight className="hidden h-3.5 w-3.5 shrink-0 text-[var(--lp-fg-dim)] sm:block" />
                )}
              </div>
            ))}
          </div>

          <div className="mt-5 rounded-xl border border-[color-mix(in_oklch,var(--lp-danger)_42%,transparent)] bg-[color-mix(in_oklch,var(--lp-danger)_9%,transparent)] p-4">
            <div className="flex items-center gap-2">
              <TriangleAlert className="h-4 w-4 text-[var(--lp-danger)]" />
              <span className="text-[13.5px] font-medium text-[var(--lp-danger)]">
                溯源结论
              </span>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--lp-fg-dim)]">
              {CHAIN_CASE.verdict}
            </p>
          </div>
        </div>

        {/* 处理链路 */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE.map((p) => {
            const Icon = p.icon;
            return (
              <div
                key={p.title}
                className="lp-card rounded-2xl border border-[var(--lp-line)] p-5 transition-colors hover:border-[var(--lp-line-strong)]"
              >
                <span className="lp-icon">
                  <Icon className="h-4 w-4" />
                </span>
                <h4 className="mt-4 text-[15px] font-semibold">{p.title}</h4>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--lp-fg-dim)]">
                  {p.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── 溯源 ── */}
      <section
        id="trace"
        className="relative mx-auto max-w-6xl scroll-mt-20 px-6 py-20"
      >
        <SectionHeading eyebrow="溯源关联" title="关联是可选的，但一旦建立就得算数" />

        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          {TRACE_POINTS.map((t, i) => (
            <div
              key={t.title}
              className="lp-card rounded-2xl border border-[var(--lp-line)] p-6 transition-colors hover:border-[var(--lp-line-strong)]"
            >
              <span className="font-mono text-[11px] tracking-[0.18em] text-[var(--lp-c1)]">
                0{i + 1}
              </span>
              <h3 className="mt-3 text-[16px] font-semibold">{t.title}</h3>
              <p className="mt-2.5 text-[14px] leading-relaxed text-[var(--lp-fg-dim)]">
                {t.desc}
              </p>
            </div>
          ))}
        </div>

        <div className="lp-card mt-4 rounded-2xl border border-[var(--lp-line)] p-7">
          <p className="text-[15px] leading-relaxed text-[var(--lp-fg-dim)]">
            <span className="font-semibold text-[var(--lp-fg)]">
              管理员确认，系统只出候选：
            </span>
            规则匹配出来的只是一组「可能同源」的记录对，系统不会自作主张把它们连起来。
            确认之后才成为数据链的一部分，参与逆向追踪；
            链不对了，随时可以解除 —— 确认与解除都会写进操作日志。
          </p>
        </div>
      </section>

      {/* ── 页脚 CTA ── */}
      <section className="relative mx-auto max-w-6xl px-6 pb-24 pt-6">
        <div className="lp-card relative overflow-hidden rounded-3xl border border-[var(--lp-line-strong)] px-6 py-16 text-center">
          <div className="lp-hero-glow" aria-hidden />
          <h2 className="relative text-[26px] font-bold leading-tight sm:text-[34px]">
            让残留有迹可循，<span className="lp-gradient-text">让源头无处可藏</span>
          </h2>
          <p className="relative mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-[var(--lp-fg-dim)]">
            收进来、判出来、警起来、追下去 —— 一条链路走完。
          </p>
          <Link
            to="/login"
            className="group relative mt-9 inline-flex h-12 items-center gap-2 rounded-full bg-[var(--lp-c1)] px-8 text-[15px] font-medium text-white shadow-[0_8px_20px_-6px] shadow-[var(--lp-c1)]/45 transition-transform hover:scale-[1.02]"
          >
            登录开始使用
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </section>

      {/* ── 页脚 ── */}
      <footer className="border-t border-[var(--lp-line)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-[13px] text-[var(--lp-fg-dim)] sm:flex-row">
          <div className="flex items-center gap-2">
            <BrandMark className="h-5 w-5" />
            <span>
              {BRAND.nameCn} · {BRAND.name}
            </span>
          </div>
          <p>{BRAND.tagline} · 水产养殖药残监测数据的智能化收集、预警、分析服务</p>
        </div>
      </footer>
    </div>
  );
}

/** 统一的区块标题：小号 eyebrow + 大号主标题 + 居中。 */
function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="text-center">
      <p className="lp-eyebrow">{eyebrow}</p>
      <h2 className="mt-3 text-[28px] font-bold leading-tight sm:text-[34px]">{title}</h2>
    </div>
  );
}

/** Hero 右侧配图 —— 五环节链条示意 */
function ChainIllustration() {
  return (
    <div className="relative">
      <div className="lp-card rounded-3xl border border-[var(--lp-line)] p-6">
        <div className="flex items-center justify-between">
          <span className="text-[12px] tracking-[0.16em] text-[var(--lp-fg-dim)]">
            FULL CHAIN
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--lp-line-strong)] px-2.5 py-1 text-[11px] text-[var(--lp-c1)]">
            <span className="lp-pill-dot" />
            实时监测
          </span>
        </div>

        <div className="mt-6 space-y-3">
          {CHAIN_STAGES.map((s, i) => (
            <div key={s.key} className="flex items-center gap-3">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[12px] font-semibold"
                style={{
                  background: `color-mix(in oklch, ${s.color} 16%, transparent)`,
                  color: s.color,
                }}
              >
                {i + 1}
              </span>
              <span className="w-14 shrink-0 text-[13px]">{s.label}</span>
              <span className="h-px flex-1 bg-[var(--lp-line)]" />
              <span className="shrink-0 font-mono text-[11px] text-[var(--lp-fg-dim)]">
                {i === 0 ? "起点" : i === 4 ? "终点" : "衔接"}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-[var(--lp-line)] pt-5">
          <div>
            <p className="text-[11px] text-[var(--lp-fg-dim)]">监测参数</p>
            <p className="mt-1 text-[19px] font-semibold text-[var(--lp-c1)]">
              10+
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[var(--lp-fg-dim)]">管理环节</p>
            <p className="mt-1 text-[19px] font-semibold text-[var(--lp-c2)]">
              5 段
            </p>
          </div>
        </div>
      </div>

      {/* 漂浮的图标 */}
      <span className="absolute -top-4 -right-3 hidden h-10 w-10 items-center justify-center rounded-xl border border-[var(--lp-line-strong)] bg-[var(--lp-bg)] text-[var(--lp-c1)] sm:flex hi-float">
        <Fish className="h-5 w-5" />
      </span>
      <span
        className="absolute -bottom-4 -left-3 hidden h-10 w-10 items-center justify-center rounded-xl border border-[var(--lp-line-strong)] bg-[var(--lp-bg)] text-[var(--lp-c2)] sm:flex hi-float"
        style={{ animationDelay: "1.4s" }}
      >
        <ShieldCheck className="h-5 w-5" />
      </span>
      <span className="absolute -top-2 left-6 hidden h-8 w-8 items-center justify-center rounded-lg border border-[var(--lp-line-strong)] bg-[var(--lp-bg)] text-[var(--lp-c1)] sm:flex hi-float">
        <Waves className="h-4 w-4" />
      </span>
    </div>
  );
}

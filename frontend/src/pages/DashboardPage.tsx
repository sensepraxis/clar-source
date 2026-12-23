/**
 * 总览看板 —— 全链条一屏。
 *
 * 图表配置：
 *   - 全链条合格率走势（折线 + 面积）
 *   - 各环节检测量趋势（堆叠面积）
 *   - 环节合格率对比（横向条形）
 *   - 风险等级构成（环形）
 *   - 药物参数检出排行（横向条形）
 *   - 区域 / 品种 / 主体 TOP（横向条形）
 *   - 环节 × 月份合格率热力
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  FlaskConical,
  RefreshCw,
  TriangleAlert,
  Users,
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard, EmptyState } from "@/components/ui/stat-card";
import { Button } from "@/components/ui/button";
import {
  AreaChart,
  BarChart,
  CHART_PALETTE,
  DonutChart,
  HeatmapChart,
  LineChart,
  MiniBar,
} from "@/components/charts/chart-kit";
import { fetchOverview } from "@/api";
import { useMeta } from "@/lib/meta";
import { monthLabel, num, pct } from "@/lib/format";
import type { Overview } from "@/types";

export default function DashboardPage() {
  const { stageMap, stageOrder } = useMeta();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [months, setMonths] = useState(12);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchOverview(months)
      .then((res) => {
        if (alive) setData(res);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [months]);

  /** 环节 × 月份 检测量热力矩阵 */
  const heatmap = useMemo(() => {
    if (!data) {
      return { rows: [] as string[], columns: [] as string[], values: [] as number[][] };
    }
    const cols = data.overall_trend.map((t) => t.month);
    const rows = stageOrder.map((s) => stageMap[s]?.label ?? s);
    const values = stageOrder.map((stage) =>
      cols.map(
        (m) => Number(data.stage_trend.find((r) => r.month === m)?.[stage] ?? 0),
      ),
    );
    return { rows, columns: cols.map(monthLabel), values };
  }, [data, stageOrder, stageMap]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-xl border bg-card" />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-xl border bg-card" />
          <div className="h-72 animate-pulse rounded-xl border bg-card" />
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <EmptyState
        icon={<Activity className="h-5 w-5" />}
        title="暂时无法加载总览数据"
        description="请确认后端服务已启动，然后重试。"
      />
    );
  }

  const m = data.metrics;
  const trendLabels = data.overall_trend.map((t) => monthLabel(t.month));
  const maxSubject = Math.max(1, ...data.subject_top.map((s) => s.value));

  return (
    <div className="space-y-4">
      {/* ── KPI ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand/10 px-2.5 py-1 text-[11.5px] text-brand">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" />
            全链条监测中
          </span>
          <span className="text-[12px] text-muted-foreground">
            统计口径：各环节独立计算 · 近 {months} 个月
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border bg-card p-0.5">
            {[6, 12, 24].map((mth) => (
              <button
                key={mth}
                type="button"
                onClick={() => setMonths(mth)}
                className={
                  months === mth
                    ? "rounded-md bg-secondary px-2.5 py-1 text-[12px] font-medium"
                    : "rounded-md px-2.5 py-1 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
                }
              >
                {mth} 月
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setMonths((v) => v)}
            disabled={loading}
          >
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            刷新
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="累计检测批次"
          value={num(m.total)}
          unit="条"
          icon={<Activity className="h-4 w-4" />}
          hint={`覆盖 ${stageOrder.length} 个环节 · ${m.subject_count} 家主体`}
        />
        <StatCard
          label="总体合格率"
          value={pct(m.pass_rate)}
          tone="done"
          icon={<CheckCircle2 className="h-4 w-4" />}
          hint={`合格 ${num(m.passed)} · 不合格 ${num(m.failed)}`}
        />
        <StatCard
          label="超标率"
          value={pct(m.exceed_rate)}
          tone={m.exceed_rate > 10 ? "danger" : "warn"}
          icon={<TriangleAlert className="h-4 w-4" />}
          hint="不合格批次占全部检测批次比例"
        />
        <StatCard
          label="近 30 天检测"
          value={num(m.recent_30d)}
          unit="条"
          tone="info"
          icon={<Users className="h-4 w-4" />}
          hint={`其中 ${num(m.recent_failed)} 条不合格`}
        />
      </div>

      {/* ── 环节概览 ── */}
      <Card>
        <CardHeader>
          <CardTitle>
            <Boxes className="h-4 w-4 text-brand" />
            五环节运行概览
          </CardTitle>
          <span className="text-[12px] text-muted-foreground">
            每个环节按各自口径独立统计
          </span>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {data.stages.map((s) => (
            <Link
              key={s.stage}
              to={`/app/stage/${s.stage}`}
              className="group rounded-xl border bg-muted/60 p-3.5 transition-colors hover:border-brand/40"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[12.5px] font-medium">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: s.color }}
                  />
                  {s.full_label}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
              <p className="mt-2.5 text-[22px] font-semibold leading-none tabular-nums">
                {pct(s.pass_rate)}
              </p>
              <p className="mt-1 text-[11.5px] text-muted-foreground">
                合格率 · 共 {num(s.total)} 条
              </p>
              <div className="mt-2.5">
                <MiniBar
                  value={s.pass_rate}
                  max={100}
                  color={s.color}
                  width={999}
                />
              </div>
              <div className="mt-2.5 flex items-center gap-2 text-[11px]">
                <span className="text-muted-foreground">超标 {s.exceed_count}</span>
                {s.forbidden_count > 0 && (
                  <span className="text-status-danger">
                    禁用药 {s.forbidden_count}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </CardContent>
      </Card>

      {/* ── 趋势 ── */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>全链条合格率走势</CardTitle>
            <span className="text-[12px] text-muted-foreground">
              近 {months} 个月
            </span>
          </CardHeader>
          <CardContent>
            <LineChart
              labels={trendLabels}
              series={[
                {
                  name: "合格率",
                  color: "#0e9fae",
                  values: data.overall_trend.map((t) => t.pass_rate),
                  area: true,
                },
              ]}
              height={230}
              yMax={100}
              formatValue={(v) => `${v}%`}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>各环节检测量趋势</CardTitle>
            <span className="text-[12px] text-muted-foreground">堆叠构成</span>
          </CardHeader>
          <CardContent>
            <AreaChart
              labels={data.stage_trend.map((r) => monthLabel(r.month))}
              series={stageOrder.map((stage, i) => ({
                name: stageMap[stage]?.label ?? stage,
                color: stageMap[stage]?.color ?? CHART_PALETTE[i % CHART_PALETTE.length],
                values: data.stage_trend.map((r) => Number(r[stage] ?? 0)),
              }))}
              height={230}
              stacked
            />
          </CardContent>
        </Card>
      </div>

      {/* ── 风险 / 参数 ── */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <Card>
          <CardHeader>
            <CardTitle>风险等级构成</CardTitle>
          </CardHeader>
          <CardContent>
            <DonutChart
              items={data.risk_distribution.map((r) => ({
                name: r.label,
                value: r.count,
                color: r.color,
              }))}
              centerValue={String(m.total)}
              centerLabel="总检测批次"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <FlaskConical className="h-4 w-4 text-brand" />
              药物参数检出排行
            </CardTitle>
            <Link
              to="/app/drugs"
              className="text-[12px] text-brand transition-opacity hover:opacity-80"
            >
              字典管理 →
            </Link>
          </CardHeader>
          <CardContent>
            <BarChart
              horizontal
              labels={data.drug_overview.map((d) => d.name)}
              values={data.drug_overview.map((d) => d.detected)}
              colors={data.drug_overview.map((d) =>
                d.forbidden ? "#dc2626" : d.exceeded > 0 ? "#d97706" : "#0e9fae",
              )}
              valueSuffix=" 次"
              height={Math.max(160, data.drug_overview.length * 26)}
            />
            <p className="mt-3 text-[11.5px] text-muted-foreground">
              红色 = 禁用药，黄色 = 存在超标批次
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ── 环节合格率对比 + 热力 ── */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>各环节合格率对比</CardTitle>
          </CardHeader>
          <CardContent>
            <BarChart
              horizontal
              labels={data.stages.map((s) => s.full_label)}
              values={data.stages.map((s) => s.pass_rate)}
              colors={data.stages.map((s) => s.color)}
              valueSuffix="%"
              height={Math.max(140, data.stages.length * 28)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>环节 × 月份 检测量热力</CardTitle>
            <span className="text-[12px] text-muted-foreground">
              颜色越亮 = 检测批次越多
            </span>
          </CardHeader>
          <CardContent>
            <HeatmapChart
              rows={heatmap.rows}
              columns={heatmap.columns}
              values={heatmap.values}
              formatValue={(v) => `${v}`}
            />
          </CardContent>
        </Card>
      </div>

      {/* ── TOP 榜 ── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>区域 TOP</CardTitle>
          </CardHeader>
          <CardContent>
            <BarChart
              horizontal
              labels={data.region_rank.map((r) => r.name)}
              values={data.region_rank.map((r) => r.value)}
              valueSuffix=" 条"
              height={Math.max(120, data.region_rank.length * 26)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>品种 TOP</CardTitle>
          </CardHeader>
          <CardContent>
            <BarChart
              horizontal
              labels={data.species_rank.map((r) => r.name)}
              values={data.species_rank.map((r) => r.value)}
              colors={data.species_rank.map((_, i) =>
                CHART_PALETTE[i % CHART_PALETTE.length],
              )}
              valueSuffix=" 条"
              height={Math.max(120, data.species_rank.length * 26)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>主体检测量 TOP</CardTitle>
            <Link
              to="/app/subjects"
              className="text-[12px] text-brand transition-opacity hover:opacity-80"
            >
              全部主体 →
            </Link>
          </CardHeader>
          <CardContent>
            {data.subject_top.length === 0 ? (
              <p className="py-8 text-center text-[12.5px] text-muted-foreground">
                暂无主体关联数据
              </p>
            ) : (
              <ul className="space-y-2.5">
                {data.subject_top.map((s, i) => (
                  <li key={s.name} className="flex items-center gap-3">
                    <span className="w-4 shrink-0 font-mono text-[11px] text-muted-foreground">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12.5px]">
                      {s.name}
                    </span>
                    <MiniBar value={s.value} max={maxSubject} width={64} />
                    <span className="w-8 shrink-0 text-right font-mono text-[12px]">
                      {s.value}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

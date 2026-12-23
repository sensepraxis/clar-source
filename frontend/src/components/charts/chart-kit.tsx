/**
 * 图表基础件 —— 自绘 SVG 图表，不引第三方图表库。
 *
 * 为什么自绘
 * ----------
 * 1. 依赖更少（打包体积小、离线可用）；
 * 2. 完全掌控暗色主题下的配色、留白与交互；
 * 3. 与设计 token（--brand / --status-*）天然一致。
 *
 * 提供的图表：
 *   - ``LineChart``    多序列折线（趋势、合格率走势）
 *   - ``AreaChart``    堆叠 / 叠放面积（各环节检测量构成）
 *   - ``BarChart``     竖向柱状 / 横向条形（参数检出、品种分布）
 *   - ``DonutChart``   环形（判定 / 风险等级占比）
 *   - ``RadarChart``   雷达（多指标横向对比）
 *   - ``HeatmapChart`` 热力（月份 × 环节合格率）
 */
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// ─── 通用 ───────────────────────────────────────────────────────────────────

export const CHART_PALETTE = [
  "#0e9fae",
  "#7c5cf0",
  "#0284c7",
  "#d97706",
  "#059669",
  "#dc2626",
  "#db2777",
  "#2563eb",
  "#ea580c",
  "#16a34a",
];

export const AXIS_COLOR = "oklch(0.52 0.015 250)";
export const GRID_COLOR = "oklch(0.24 0.015 250 / 10%)";

interface TipState {
  x: number;
  y: number;
  content: ReactNode;
}

/** 图表外壳：负责标题、说明、图例与 tooltip 定位。 */
export function ChartFrame({
  title,
  subtitle,
  legend,
  children,
  className,
  action,
}: {
  title?: string;
  subtitle?: string;
  legend?: { name: string; color: string }[];
  children: (tip: {
    show: (x: number, y: number, content: ReactNode) => void;
    hide: () => void;
  }) => ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const [tip, setTip] = useState<TipState | null>(null);

  const api = useMemo(
    () => ({
      show: (x: number, y: number, content: ReactNode) => setTip({ x, y, content }),
      hide: () => setTip(null),
    }),
    [],
  );

  return (
    <div className={cn("relative", className)}>
      {(title || legend || action) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h3 className="text-[14px] font-semibold leading-tight">{title}</h3>
            )}
            {subtitle && (
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                {subtitle}
              </p>
            )}
          </div>
          {action}
        </div>
      )}
      {legend && legend.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {legend.map((l) => (
            <span
              key={l.name}
              className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-[2px]"
                style={{ background: l.color }}
              />
              {l.name}
            </span>
          ))}
        </div>
      )}
      {children(api)}
      {tip && (
        <div
          className="chart-tip"
          style={{
            left: tip.x,
            top: tip.y,
            transform: "translate(-50%, calc(-100% - 10px))",
          }}
        >
          {tip.content}
        </div>
      )}
    </div>
  );
}

/** 坐标轴刻度 —— 计算「好看」的刻度间隔。 */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(6)));
  }
  if (ticks[ticks.length - 1] < max) {
    ticks.push(Number((ticks[ticks.length - 1] + step).toFixed(6)));
  }
  return ticks;
}

/** 折线路径 */
export function linePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  return points
    .map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`))
    .join(" ");
}

// ─── 折线图 ─────────────────────────────────────────────────────────────────

export interface LineSeries {
  name: string;
  color: string;
  values: number[];
  suffix?: string;
  area?: boolean;
  dashed?: boolean;
}

export function LineChart({
  labels,
  series,
  height = 240,
  yMax,
  formatValue,
}: {
  labels: string[];
  series: LineSeries[];
  height?: number;
  yMax?: number;
  formatValue?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [w, setW] = useState(720);

  const padL = 44;
  const padR = 16;
  const padT = 14;
  const padB = 30;
  const innerW = Math.max(10, w - padL - padR);
  const innerH = Math.max(10, height - padT - padB);

  const dataMax = Math.max(
    1,
    ...series.flatMap((s) => s.values.map((v) => (Number.isFinite(v) ? v : 0))),
  );
  const max = yMax ?? dataMax * 1.12;
  const ticks = niceTicks(max, 4);
  const top = ticks[ticks.length - 1];

  const xAt = (i: number) =>
    padL + (labels.length <= 1 ? innerW / 2 : (i * innerW) / (labels.length - 1));
  const yAt = (v: number) => padT + innerH - (v / top) * innerH;

  const pathFor = (values: number[]) =>
    linePath(values.map((v, i) => ({ x: xAt(i), y: yAt(v || 0) })));

  const areaFor = (values: number[]) => {
    const pts = values.map((v, i) => ({ x: xAt(i), y: yAt(v || 0) }));
    if (pts.length === 0) return "";
    const base = padT + innerH;
    return `${pathFor(values)} L ${pts[pts.length - 1].x} ${base} L ${pts[0].x} ${base} Z`;
  };

  const labelStep = Math.ceil(labels.length / 8);

  return (
    <div
      className="relative"
      ref={(el) => {
        if (el && el.clientWidth !== w) setW(el.clientWidth);
      }}
    >
      <svg
        className="chart-svg"
        height={height}
        viewBox={`0 0 ${w} ${height}`}
        preserveAspectRatio="none"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={padL}
              x2={w - padR}
              y1={yAt(t)}
              y2={yAt(t)}
              stroke={GRID_COLOR}
              strokeWidth={1}
            />
            <text
              x={padL - 8}
              y={yAt(t) + 3.5}
              textAnchor="end"
              fontSize={11}
              fill={AXIS_COLOR}
            >
              {formatValue ? formatValue(t) : t}
            </text>
          </g>
        ))}

        {labels.map((l, i) =>
          i % labelStep === 0 || i === labels.length - 1 ? (
            <text
              key={`${l}-${i}`}
              x={xAt(i)}
              y={height - 8}
              textAnchor="middle"
              fontSize={11}
              fill={AXIS_COLOR}
            >
              {l}
            </text>
          ) : null,
        )}

        {series
          .filter((s) => s.area)
          .map((s) => (
            <path
              key={`a-${s.name}`}
              d={areaFor(s.values)}
              fill={s.color}
              opacity={0.12}
            />
          ))}

        {series.map((s) => (
          <path
            key={`l-${s.name}`}
            d={pathFor(s.values)}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={s.dashed ? "5 4" : undefined}
          />
        ))}

        {hover !== null &&
          series.map((s) => (
            <circle
              key={`p-${s.name}`}
              cx={xAt(hover)}
              cy={yAt(s.values[hover] || 0)}
              r={3.5}
              fill="#ffffff"
              stroke={s.color}
              strokeWidth={2}
            />
          ))}

        {hover !== null && (
          <line
            x1={xAt(hover)}
            x2={xAt(hover)}
            y1={padT}
            y2={padT + innerH}
            stroke="oklch(0.24 0.015 250 / 22%)"
            strokeWidth={1}
          />
        )}

        {labels.map((_, i) => (
          <rect
            key={`h-${i}`}
            x={xAt(i) - innerW / Math.max(1, labels.length) / 2}
            y={padT}
            width={innerW / Math.max(1, labels.length)}
            height={innerH}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>

      {hover !== null && (
        <div className="pointer-events-none absolute right-2 top-2 rounded-lg border bg-popover/95 px-2.5 py-1.5 text-[11px] shadow-lg">
          <div className="mb-1 font-medium">{labels[hover]}</div>
          <div className="space-y-0.5">
            {series.map((s) => (
              <div key={s.name} className="flex items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: s.color }}
                />
                <span className="text-muted-foreground">{s.name}</span>
                <span className="ml-auto pl-3 font-mono">
                  {formatValue
                    ? formatValue(s.values[hover] ?? 0)
                    : `${s.values[hover] ?? 0}${s.suffix ?? ""}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 面积图（堆叠） ─────────────────────────────────────────────────────────

export function AreaChart({
  labels,
  series,
  height = 240,
  stacked = false,
}: {
  labels: string[];
  series: { name: string; color: string; values: number[] }[];
  height?: number;
  stacked?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [w, setW] = useState(720);
  const padL = 44;
  const padR = 16;
  const padT = 14;
  const padB = 30;
  const innerW = Math.max(10, w - padL - padR);
  const innerH = Math.max(10, height - padT - padB);

  const totals = labels.map((_, i) =>
    stacked
      ? series.reduce((sum, s) => sum + (s.values[i] || 0), 0)
      : Math.max(0, ...series.map((s) => s.values[i] || 0)),
  );
  const ticks = niceTicks(Math.max(1, ...totals), 4);
  const top = ticks[ticks.length - 1];

  const xAt = (i: number) =>
    padL + (labels.length <= 1 ? innerW / 2 : (i * innerW) / (labels.length - 1));

  const baselines = labels.map((_, i) => {
    let acc = 0;
    return series.map((s) => {
      const base = acc;
      if (stacked) acc += s.values[i] || 0;
      return base;
    });
  });

  const yAt = (v: number) => padT + innerH - (v / top) * innerH;
  const labelStep = Math.ceil(labels.length / 8);

  return (
    <div
      className="relative"
      ref={(el) => {
        if (el && el.clientWidth !== w) setW(el.clientWidth);
      }}
    >
      <svg
        className="chart-svg"
        height={height}
        viewBox={`0 0 ${w} ${height}`}
        preserveAspectRatio="none"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={padL}
              x2={w - padR}
              y1={yAt(t)}
              y2={yAt(t)}
              stroke={GRID_COLOR}
              strokeWidth={1}
            />
            <text
              x={padL - 8}
              y={yAt(t) + 3.5}
              textAnchor="end"
              fontSize={11}
              fill={AXIS_COLOR}
            >
              {t}
            </text>
          </g>
        ))}

        {labels.map((l, i) =>
          i % labelStep === 0 || i === labels.length - 1 ? (
            <text
              key={`${l}-${i}`}
              x={xAt(i)}
              y={height - 8}
              textAnchor="middle"
              fontSize={11}
              fill={AXIS_COLOR}
            >
              {l}
            </text>
          ) : null,
        )}

        {series.map((s, si) => {
          const upper = labels.map((_, i) => {
            if (stacked) {
              const base = baselines[i][si] ?? 0;
              return base + (s.values[i] || 0);
            }
            return s.values[i] || 0;
          });
          const lower = labels.map((_, i) => baselines[i][si] ?? 0);
          const pts = labels.map((_, i) => ({ x: xAt(i), y: yAt(upper[i]) }));
          const d =
            `${linePath(pts)} ` +
            `L ${xAt(labels.length - 1)} ${yAt(lower[lower.length - 1])} ` +
            `L ${xAt(0)} ${yAt(lower[0])} Z`;
          return <path key={s.name} d={d} fill={s.color} opacity={0.35} />;
        })}

        {stacked &&
          series.map((s, si) => {
            const pts = labels.map((_, i) => {
              const base = baselines[i][si] ?? 0;
              return { x: xAt(i), y: yAt(base) };
            });
            return (
              <path
                key={`sep-${s.name}`}
                d={linePath(pts)}
                fill="none"
                stroke={s.color}
                strokeWidth={1.2}
                opacity={0.85}
              />
            );
          })}

        {hover !== null && (
          <line
            x1={xAt(hover)}
            x2={xAt(hover)}
            y1={padT}
            y2={padT + innerH}
            stroke="oklch(0.24 0.015 250 / 25%)"
            strokeWidth={1}
          />
        )}

        {labels.map((_, i) => (
          <rect
            key={`h-${i}`}
            x={xAt(i) - innerW / Math.max(1, labels.length) / 2}
            y={padT}
            width={innerW / Math.max(1, labels.length)}
            height={innerH}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>

      {hover !== null && (
        <div className="pointer-events-none absolute right-2 top-2 rounded-lg border bg-popover/95 px-2.5 py-1.5 text-[11px] shadow-lg">
          <div className="mb-1 font-medium">{labels[hover]}</div>
          <div className="space-y-0.5">
            {series.map((s) => (
              <div key={s.name} className="flex items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: s.color }}
                />
                <span className="text-muted-foreground">{s.name}</span>
                <span className="ml-auto pl-3 font-mono">{s.values[hover] ?? 0}</span>
              </div>
            ))}
            {stacked && (
              <div className="mt-1 flex items-center gap-1.5 border-t pt-1">
                <span className="text-muted-foreground">合计</span>
                <span className="ml-auto font-mono">{totals[hover]}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 柱状图 / 条形图 ────────────────────────────────────────────────────────

export function BarChart({
  labels,
  values,
  colors,
  height = 220,
  horizontal = false,
  valueSuffix = "",
  onSelect,
}: {
  labels: string[];
  values: number[];
  colors?: string[];
  height?: number;
  horizontal?: boolean;
  valueSuffix?: string;
  onSelect?: (index: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [w, setW] = useState(720);

  if (horizontal) {
    const rowH = 26;
    const h = Math.max(height, labels.length * rowH + 12);
    const labelW = Math.min(
      160,
      Math.max(80, ...labels.map((l) => l.length * 12)),
    );
    const barW = Math.max(10, w - labelW - 56);
    const max = Math.max(1, ...values);

    return (
      <div
        className="relative"
        ref={(el) => {
          if (el && el.clientWidth !== w) setW(el.clientWidth);
        }}
      >
        <svg className="chart-svg" height={h} viewBox={`0 0 ${w} ${h}`}>
          {labels.map((l, i) => {
            const y = i * rowH + 4;
            const len = (values[i] / max) * barW;
            const color =
              colors?.[i] ?? CHART_PALETTE[i % CHART_PALETTE.length];
            return (
              <g
                key={l}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onSelect?.(i)}
                className={onSelect ? "cursor-pointer" : undefined}
              >
                <rect x={0} y={y} width={w} height={rowH - 4} fill="transparent" />
                <text
                  x={0}
                  y={y + rowH / 2 - 1}
                  dominantBaseline="middle"
                  fontSize={11.5}
                  fill={hover === i ? "#0e9fae" : AXIS_COLOR}
                >
                  {l.length > 11 ? `${l.slice(0, 11)}…` : l}
                </text>
                <rect
                  x={labelW}
                  y={y + 4}
                  width={Math.max(2, len)}
                  height={rowH - 14}
                  rx={3}
                  fill={color}
                  opacity={hover === null || hover === i ? 0.9 : 0.45}
                />
                <text
                  x={labelW + len + 6}
                  y={y + rowH / 2 - 1}
                  dominantBaseline="middle"
                  fontSize={11}
                  fill={AXIS_COLOR}
                >
                  {values[i]}
                  {valueSuffix}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  const padL = 40;
  const padR = 12;
  const padT = 12;
  const padB = 34;
  const innerW = Math.max(10, w - padL - padR);
  const innerH = Math.max(10, height - padT - padB);
  const ticks = niceTicks(Math.max(1, ...values), 4);
  const top = ticks[ticks.length - 1];
  const slot = innerW / Math.max(1, labels.length);
  const barW = Math.min(44, slot * 0.62);
  const yAt = (v: number) => padT + innerH - (v / top) * innerH;
  const labelStep = Math.ceil(labels.length / 10);

  return (
    <div
      className="relative"
      ref={(el) => {
        if (el && el.clientWidth !== w) setW(el.clientWidth);
      }}
    >
      <svg className="chart-svg" height={height} viewBox={`0 0 ${w} ${height}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={padL}
              x2={w - padR}
              y1={yAt(t)}
              y2={yAt(t)}
              stroke={GRID_COLOR}
              strokeWidth={1}
            />
            <text
              x={padL - 8}
              y={yAt(t) + 3.5}
              textAnchor="end"
              fontSize={11}
              fill={AXIS_COLOR}
            >
              {t}
            </text>
          </g>
        ))}
        {labels.map((l, i) => {
          const x = padL + slot * i + (slot - barW) / 2;
          const v = values[i] || 0;
          const y = yAt(v);
          const color =
            colors?.[i] ?? CHART_PALETTE[i % CHART_PALETTE.length];
          return (
            <g
              key={l}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onSelect?.(i)}
              className={onSelect ? "cursor-pointer" : undefined}
            >
              <rect
                x={padL + slot * i}
                y={padT}
                width={slot}
                height={innerH}
                fill="transparent"
              />
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(1, padT + innerH - y)}
                rx={3}
                fill={color}
                opacity={hover === null || hover === i ? 0.92 : 0.45}
              />
            </g>
          );
        })}
        {labels.map((l, i) =>
          i % labelStep === 0 ? (
            <text
              key={`${l}-${i}`}
              x={padL + slot * i + slot / 2}
              y={height - 12}
              textAnchor="middle"
              fontSize={11}
              fill={AXIS_COLOR}
            >
              {l.length > 8 ? `${l.slice(0, 8)}…` : l}
            </text>
          ) : null,
        )}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute right-2 top-2 rounded-lg border bg-popover/95 px-2.5 py-1.5 text-[11px] shadow-lg">
          <div className="font-medium">{labels[hover]}</div>
          <div className="font-mono">
            {values[hover]}
            {valueSuffix}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 环形图 ─────────────────────────────────────────────────────────────────

export function DonutChart({
  items,
  size = 180,
  thickness = 26,
  centerLabel,
  centerValue,
}: {
  items: { name: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
}) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const r = (size - thickness) / 2;
  const c = size / 2;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke="oklch(0.24 0.015 250 / 10%)"
            strokeWidth={thickness}
          />
          {total > 0 &&
            items.map((item) => {
              const frac = item.value / total;
              const dash = frac * circumference;
              const el = (
                <circle
                  key={item.name}
                  cx={c}
                  cy={c}
                  r={r}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={thickness}
                  strokeDasharray={`${Math.max(0, dash - 2)} ${circumference}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                  transform={`rotate(-90 ${c} ${c})`}
                />
              );
              offset += dash;
              return el;
            })}
        </svg>
        {(centerValue || centerLabel) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {centerValue && (
              <span className="text-[22px] font-semibold leading-none">
                {centerValue}
              </span>
            )}
            {centerLabel && (
              <span className="mt-1 text-[11px] text-muted-foreground">
                {centerLabel}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        {items.map((item) => (
          <div key={item.name} className="flex items-center gap-2 text-[12px]">
            <span
              className="h-2 w-2 shrink-0 rounded-[2px]"
              style={{ background: item.color }}
            />
            <span className="truncate text-muted-foreground">{item.name}</span>
            <span className="ml-auto shrink-0 font-mono">{item.value}</span>
            <span className="w-12 shrink-0 text-right font-mono text-muted-foreground">
              {total > 0
                ? `${((item.value / total) * 100).toFixed(1)}%`
                : "0%"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── 雷达图 ─────────────────────────────────────────────────────────────────

export function RadarChart({
  axes,
  series,
  size = 260,
}: {
  axes: string[];
  series: { name: string; color: string; values: number[] }[];
  size?: number;
}) {
  const c = size / 2;
  const r = size / 2 - 42;
  const n = axes.length;
  if (n === 0) return null;

  const angleAt = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const pointAt = (i: number, value: number) => {
    const a = angleAt(i);
    const rr = Math.max(0, Math.min(1, value)) * r;
    return { x: c + rr * Math.cos(a), y: c + rr * Math.sin(a) };
  };

  const maxVal = Math.max(
    1,
    ...series.flatMap((s) => s.values.map((v) => (Number.isFinite(v) ? v : 0))),
  );

  const rings = [0.25, 0.5, 0.75, 1];

  return (
    <svg
      className="chart-svg mx-auto"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
    >
      {rings.map((ring) => (
        <polygon
          key={ring}
          points={axes
            .map((_, i) => {
              const a = angleAt(i);
              return `${c + r * ring * Math.cos(a)},${c + r * ring * Math.sin(a)}`;
            })
            .join(" ")}
          fill="none"
          stroke={GRID_COLOR}
          strokeWidth={1}
        />
      ))}
      {axes.map((_, i) => {
        const a = angleAt(i);
        return (
          <line
            key={i}
            x1={c}
            y1={c}
            x2={c + r * Math.cos(a)}
            y2={c + r * Math.sin(a)}
            stroke={GRID_COLOR}
            strokeWidth={1}
          />
        );
      })}
      {series.map((s) => (
        <polygon
          key={s.name}
          points={s.values
            .map((v, i) => {
              const p = pointAt(i, v / maxVal);
              return `${p.x},${p.y}`;
            })
            .join(" ")}
          fill={s.color}
          fillOpacity={0.18}
          stroke={s.color}
          strokeWidth={2}
        />
      ))}
      {series.map((s) =>
        s.values.map((v, i) => {
          const p = pointAt(i, v / maxVal);
          return (
            <circle
              key={`${s.name}-${i}`}
              cx={p.x}
              cy={p.y}
              r={3}
              fill={s.color}
            />
          );
        }),
      )}
      {axes.map((label, i) => {
        const a = angleAt(i);
        const lx = c + (r + 20) * Math.cos(a);
        const ly = c + (r + 20) * Math.sin(a);
        return (
          <text
            key={label}
            x={lx}
            y={ly}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={11}
            fill={AXIS_COLOR}
          >
            {label}
          </text>
        );
      })}
    </svg>
  );
}

// ─── 热力图 ─────────────────────────────────────────────────────────────────

export function HeatmapChart({
  rows,
  columns,
  values,
  colors = ["#e2f4f7", "#a9dfe6", "#5fc2cf", "#7c5cf0"],
  formatValue,
}: {
  rows: string[];
  columns: string[];
  values: number[][];
  colors?: string[];
  formatValue?: (v: number) => string;
}) {
  const max = Math.max(1, ...values.flatMap((r) => r.map((v) => v || 0)));
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);

  const colorAt = (v: number) => {
    const ratio = v / max;
    const idx = Math.min(colors.length - 1, Math.floor(ratio * colors.length));
    return colors[idx];
  };

  /**
   * 文字颜色按「实际底色」的相对亮度决定，而不是按数值阈值 ——
   * 浅色阶梯上的深青字、以及深紫阶梯上的白字，才能都达到可读对比度。
   */
  const textAt = (v: number) => {
    const ratio = v / max;
    const idx = Math.min(colors.length - 1, Math.floor(ratio * colors.length));
    // 只有最后一档（品牌紫等深色）需要白字
    return idx >= colors.length - 1 ? "#ffffff" : "#0f3b42";
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-[11px]">
        <thead>
          <tr>
            <th className="w-20 px-1 py-1 text-left font-normal text-muted-foreground" />
            {columns.map((c) => (
              <th
                key={c}
                className="px-1 py-1 text-center font-normal text-muted-foreground whitespace-nowrap"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={r}>
              <td className="px-1 py-1 text-right text-muted-foreground whitespace-nowrap">
                {r}
              </td>
              {columns.map((c, ci) => {
                const v = values[ri]?.[ci] ?? 0;
                const active = hover?.r === ri && hover?.c === ci;
                return (
                  <td key={c} className="p-0">
                    <div
                      className="flex h-7 min-w-11 items-center justify-center rounded-[3px] font-mono text-[10.5px] transition-transform"
                      style={{
                        background: colorAt(v),
                        color: textAt(v),
                        outline: active ? "1px solid oklch(0.24 0.015 250 / 55%)" : undefined,
                      }}
                      onMouseEnter={() => setHover({ r: ri, c: ci })}
                      onMouseLeave={() => setHover(null)}
                      title={`${r} · ${c}: ${formatValue ? formatValue(v) : v}`}
                    >
                      {formatValue ? formatValue(v) : v}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── 迷你条形（表格内嵌） ───────────────────────────────────────────────────

export function MiniBar({
  value,
  max,
  color = "#0e9fae",
  width = 72,
}: {
  value: number;
  max: number;
  color?: string;
  width?: number;
}) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div
      className="h-1.5 overflow-hidden rounded-full bg-muted"
      style={{ width }}
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${ratio * 100}%`, background: color }}
      />
    </div>
  );
}

import * as React from "react";
import { cn } from "@/lib/utils";

/** 指标卡 —— 总览看板的 KPI 单元 */
export function StatCard({
  label,
  value,
  unit,
  hint,
  tone = "default",
  icon,
  trend,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: string;
  tone?: "default" | "info" | "warn" | "done" | "danger";
  icon?: React.ReactNode;
  trend?: { value: number; label: string };
}) {
  const toneColor = {
    default: "text-foreground",
    info: "text-status-info",
    warn: "text-status-warn",
    done: "text-status-done",
    danger: "text-status-danger",
  }[tone];

  return (
    <div className="relative overflow-hidden rounded-xl border bg-card p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[12px] text-muted-foreground">{label}</p>
          <p className={cn("mt-2 flex items-baseline gap-1", toneColor)}>
            <span className="text-[26px] font-semibold leading-none tracking-tight tabular-nums">
              {value}
            </span>
            {unit && (
              <span className="text-[12px] font-normal text-muted-foreground">
                {unit}
              </span>
            )}
          </p>
        </div>
        {icon && (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
            {icon}
          </span>
        )}
      </div>
      {trend && (
        <p className="mt-2.5 flex items-center gap-1.5 text-[11.5px]">
          <span
            className={cn(
              "font-mono",
              trend.value >= 0 ? "text-status-done" : "text-status-danger",
            )}
          >
            {trend.value >= 0 ? "+" : ""}
            {trend.value}
          </span>
          <span className="text-muted-foreground">{trend.label}</span>
        </p>
      )}
      {hint && (
        <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

/** 空状态 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center",
        className,
      )}
    >
      {icon && (
        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          {icon}
        </span>
      )}
      <p className="text-[14px] font-medium">{title}</p>
      {description && (
        <p className="mt-1.5 max-w-md text-[12.5px] leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** 分页条 */
export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  if (total === 0) return null;

  const window: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(pages, start + 4);
  for (let i = start; i <= end; i += 1) window.push(i);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-muted-foreground">
      <span>
        共 <span className="font-mono text-foreground">{total}</span> 条 · 第{" "}
        <span className="font-mono text-foreground">{page}</span> / {pages} 页
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="h-7 rounded-md border border-border px-2.5 transition-colors hover:bg-accent disabled:opacity-40"
        >
          上一页
        </button>
        {window.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPage(p)}
            className={
              p === page
                ? "h-7 min-w-7 rounded-md bg-primary px-2 font-mono text-primary-foreground"
                : "h-7 min-w-7 rounded-md border border-border px-2 font-mono transition-colors hover:bg-accent"
            }
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          className="h-7 rounded-md border border-border px-2.5 transition-colors hover:bg-accent disabled:opacity-40"
        >
          下一页
        </button>
      </div>
    </div>
  );
}

/** 标签页 */
export function Tabs({
  tabs,
  active,
  onChange,
  className,
}: {
  tabs: { key: string; label: string; count?: number }[];
  active: string;
  onChange: (key: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1 rounded-lg bg-muted/60 p-1", className)}>
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          onClick={() => onChange(t.key)}
          className={
            t.key === active
              ? "rounded-md bg-card px-3 py-1.5 text-[13px] font-medium shadow-sm transition-colors"
              : "rounded-md px-3 py-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
          }
        >
          {t.label}
          {t.count !== undefined && (
            <span className="ml-1.5 font-mono text-[11.5px] opacity-70">
              {t.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

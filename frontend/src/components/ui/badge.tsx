import * as React from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "default" | "info" | "warn" | "done" | "danger";

const TONE_CLASS: Record<BadgeTone, string> = {
  default:
    "border-border bg-muted text-muted-foreground",
  info: "tone-info tone-chip",
  warn: "tone-warn tone-chip",
  done: "tone-done tone-chip",
  danger: "tone-danger tone-chip",
};

export function Badge({
  className,
  tone = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium leading-4",
        TONE_CLASS[tone],
        className,
      )}
      {...props}
    />
  );
}

/** 风险等级徽标 */
export function RiskBadge({
  level,
  className,
}: {
  level: string;
  className?: string;
}) {
  const map: Record<string, { label: string; tone: BadgeTone }> = {
    normal: { label: "正常", tone: "done" },
    watch: { label: "关注", tone: "info" },
    warn: { label: "预警", tone: "warn" },
    severe: { label: "严重", tone: "danger" },
  };
  const item = map[level] ?? map.normal;
  return (
    <Badge tone={item.tone} className={className}>
      {item.label}
    </Badge>
  );
}

/** 判定结果徽标 */
export function JudgementBadge({
  judgement,
  className,
}: {
  judgement: string;
  className?: string;
}) {
  const tone: BadgeTone =
    judgement === "合格"
      ? "done"
      : judgement === "不合格"
        ? "danger"
        : "default";
  return (
    <Badge tone={tone} className={className}>
      {judgement}
    </Badge>
  );
}

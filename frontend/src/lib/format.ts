/** 数值 / 日期 / 文本格式化工具。 */

/** 百分比（保留 n 位小数） */
export function pct(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

/** 数字（千分位） */
export function num(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }
  return Number(value).toLocaleString("zh-CN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** 保留有效小数（去掉无意义的尾随 0） */
export function smart(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }
  return String(Number(value));
}

/** 日期时间只留到分钟 */
export function shortTime(value: string | null | undefined): string {
  if (!value) return "—";
  return value.replace("T", " ").slice(0, 16);
}

/** 日期只留到天 */
export function shortDate(value: string | null | undefined): string {
  if (!value) return "—";
  return value.slice(0, 10);
}

/** 月份（2026-11 → 26年11月） */
export function monthLabel(month: string | null | undefined): string {
  if (!month) return "";
  const parts = month.split("-");
  if (parts.length < 2) return month;
  return `${parts[0].slice(2)}年${Number(parts[1])}月`;
}

/** 截断长文本 */
export function truncate(text: string, max = 24): string {
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

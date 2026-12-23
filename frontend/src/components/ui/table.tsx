import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * 数据表格 —— "网格表"风格：
 *   容器 border rounded-xl overflow-hidden
 *   表头 bg-muted/40 text-[12px] uppercase tracking-wider
 *   单元格之间有竖向分隔线
 *   数据行 hover:bg-muted/40
 */
export function TableWrap({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("table-scroll overflow-x-auto rounded-xl border", className)}>
      {children}
    </div>
  );
}

export function Table({
  className,
  ...props
}: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <table
      className={cn("w-full border-collapse text-[13px]", className)}
      {...props}
    />
  );
}

export function THead({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn(
        "bg-muted/40 text-[12px] font-medium text-muted-foreground uppercase tracking-wider",
        className,
      )}
      {...props}
    />
  );
}

export function TBody({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn(className)} {...props} />;
}

export function TR({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn("transition-colors hover:bg-muted/40", className)}
      {...props}
    />
  );
}

export function TH({
  className,
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn(
        "border-b border-l border-border px-3 py-2.5 text-left align-middle font-medium whitespace-nowrap first:border-l-0",
        className,
      )}
      {...props}
    />
  );
}

export function TD({
  className,
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn(
        "border-t border-l border-border px-2.5 py-2 align-middle first:border-l-0",
        className,
      )}
      {...props}
    />
  );
}

/**
 * 药品字典页 —— 检测参数的源头。
 *
 * 字典表驱动整个宽表：新增一个参数 → 模板多一列 → 录入表单多一项 →
 * 统计与预警同步纳入。所以这一页是「扩展能力」的入口，需要说清影响面。
 */
import { useEffect, useMemo, useState } from "react";
import {
  Database,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/stat-card";
import { Table, TBody, TD, TH, THead, TR, TableWrap } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { BarChart, DonutChart } from "@/components/charts/chart-kit";
import {
  createDrug,
  deleteDrug,
  fetchDrugs,
  rescanAlerts,
  updateDrug,
} from "@/api";
import { ApiError } from "@/api/http";
import { isAdmin } from "@/lib/auth";
import type { DrugItem } from "@/types";

interface DrugForm {
  code: string;
  name: string;
  aliases: string;
  category: string;
  unit: string;
  limit_value: string;
  limit_basis: string;
  is_forbidden: boolean;
  detection_method: string;
  sort_order: string;
  enabled: boolean;
}

const EMPTY_FORM: DrugForm = {
  code: "",
  name: "",
  aliases: "",
  category: "常用药残",
  unit: "μg/kg",
  limit_value: "",
  limit_basis: "",
  is_forbidden: false,
  detection_method: "",
  sort_order: "100",
  enabled: true,
};

export default function DrugDictPage() {
  const toast = useToast();
  const [drugs, setDrugs] = useState<DrugItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [onlyForbidden, setOnlyForbidden] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DrugItem | null>(null);
  const [form, setForm] = useState<DrugForm>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<DrugItem | null>(null);

  const admin = isAdmin();

  async function load() {
    setLoading(true);
    try {
      const list = await fetchDrugs();
      setDrugs(list);
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "字典加载失败";
      toast.error("加载失败", msg);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(
    () =>
      drugs.filter((d) => {
        if (onlyForbidden && !d.is_forbidden) return false;
        if (!keyword) return true;
        const kw = keyword.toLowerCase();
        return (
          d.name.toLowerCase().includes(kw) ||
          d.code.toLowerCase().includes(kw) ||
          (d.aliases ?? "").toLowerCase().includes(kw) ||
          (d.category ?? "").toLowerCase().includes(kw)
        );
      }),
    [drugs, keyword, onlyForbidden],
  );

  /** 分类构成（环形） */
  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of drugs) {
      const k = d.category || "未分类";
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    const palette = ["#0e9fae", "#7c5cf0", "#0284c7", "#d97706", "#059669"];
    return [...map.entries()].map(([name, value], i) => ({
      name,
      value,
      color: palette[i % palette.length],
    }));
  }, [drugs]);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, sort_order: String(drugs.length + 1) });
    setFormOpen(true);
  }

  function openEdit(d: DrugItem) {
    setEditing(d);
    setForm({
      code: d.code,
      name: d.name,
      aliases: d.aliases ?? "",
      category: d.category ?? "",
      unit: d.unit ?? "",
      limit_value:
        d.limit_value == null ? "" : String(d.limit_value),
      limit_basis: d.limit_basis ?? "",
      is_forbidden: Boolean(d.is_forbidden),
      detection_method: d.detection_method ?? "",
      sort_order: String(d.sort_order ?? 100),
      enabled: Boolean(d.enabled),
    });
    setFormOpen(true);
  }

  async function onSave() {
    if (busy) return;
    if (!form.name.trim()) {
      toast.error("请填写药物名称");
      return;
    }
    if (!editing && !form.code.trim()) {
      toast.error("请填写参数编码");
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        aliases: form.aliases.trim(),
        category: form.category.trim(),
        unit: form.unit.trim(),
        limit_value:
          form.limit_value === "" ? null : Number(form.limit_value),
        limit_basis: form.limit_basis.trim(),
        is_forbidden: form.is_forbidden ? 1 : 0,
        detection_method: form.detection_method.trim(),
        sort_order: Number(form.sort_order) || 100,
        enabled: form.enabled ? 1 : 0,
      };
      if (editing) {
        await updateDrug(editing.code, payload);
        toast.success("已保存", "如限量值有变，可在列表页执行「全量重判定」");
      } else {
        await createDrug({ ...payload, code: form.code.trim() });
        toast.success(
          "已新增药物参数",
          "导入模板与录入表单已同步更新该参数",
        );
      }
      setFormOpen(false);
      void load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "保存失败";
      toast.error("保存失败", msg);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await deleteDrug(deleting.code);
      toast.success("已删除");
      setDeleting(null);
      void load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "删除失败";
      toast.error("删除失败", msg);
    } finally {
      setBusy(false);
    }
  }

  async function onRescan() {
    setBusy(true);
    try {
      const res = await rescanAlerts();
      toast.success(
        "重判定完成",
        `按当前限量值重新判定并扫描预警，生成 ${res.alerts_created ?? 0} 条新预警`,
      );
      void load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "操作失败";
      toast.error("重判定失败", msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* ── 说明卡 ── */}
      <Card className="border-brand/25 bg-brand/[0.04]">
        <CardContent className="flex flex-wrap items-start gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand">
            <Database className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium">字典表驱动整个系统</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              新增一个药物参数后：五个环节的<b className="text-foreground">
                导入模板</b>多出一列、录入表单多出一个输入项、判定与预警逻辑自动纳入、
              统计口径里多一个参数维度 —— 全程不需要改业务代码。
            </p>
          </div>
          <div className="flex items-center gap-2">
            {admin && (
              <Button
                variant="outline"
                size="sm"
                onClick={onRescan}
                disabled={busy}
              >
                <RefreshCw
                  className={busy ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
                />
                全量重判定
              </Button>
            )}
            {admin && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                新增参数
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── 概览 ── */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>参数类别构成</CardTitle>
            <span className="text-[12px] text-muted-foreground">
              共 {drugs.length} 项 · 禁用药 {drugs.filter((d) => d.is_forbidden).length} 项
            </span>
          </CardHeader>
          <CardContent>
            <DonutChart
              items={categoryData}
              centerValue={String(drugs.length)}
              centerLabel="监测参数"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>限量值分布</CardTitle>
            <span className="text-[12px] text-muted-foreground">
              有明确限量的参数
            </span>
          </CardHeader>
          <CardContent>
            {drugs.filter((d) => d.limit_value != null).length === 0 ? (
              <p className="py-10 text-center text-[12.5px] text-muted-foreground">
                暂无限量值
              </p>
            ) : (
              <BarChart
                horizontal
                labels={drugs
                  .filter((d) => d.limit_value != null)
                  .slice(0, 8)
                  .map((d) => d.name)}
                values={drugs
                  .filter((d) => d.limit_value != null)
                  .slice(0, 8)
                  .map((d) => Number(d.limit_value))}
                colors={drugs
                  .filter((d) => d.limit_value != null)
                  .slice(0, 8)
                  .map((d) => (d.is_forbidden ? "#dc2626" : "#0e9fae"))}
                height={Math.max(140, 8 * 26)}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── 列表 ── */}
      <Card>
        <CardHeader>
          <CardTitle>药物参数字典</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索名称 / 编码 / 别名"
                className="h-8 w-[220px] pl-8"
              />
            </div>
            <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] text-muted-foreground">
              <input
                type="checkbox"
                checked={onlyForbidden}
                onChange={(e) => setOnlyForbidden(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--brand)]"
              />
              只看禁用药
            </label>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              加载中…
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="没有匹配的药物参数"
                description="调整筛选条件，或新增一个监测参数。"
              />
            </div>
          ) : (
            <TableWrap>
              <Table>
                <THead>
                  <tr>
                    <TH style={{ minWidth: 110 }}>编码</TH>
                    <TH style={{ minWidth: 120 }}>名称</TH>
                    <TH style={{ minWidth: 140 }}>别名</TH>
                    <TH style={{ minWidth: 100 }}>类别</TH>
                    <TH style={{ minWidth: 80 }}>单位</TH>
                    <TH style={{ minWidth: 100 }}>限量值</TH>
                    <TH style={{ minWidth: 90 }}>属性</TH>
                    <TH style={{ minWidth: 180 }}>限量依据</TH>
                    <TH style={{ minWidth: 140 }}>检测方法</TH>
                    <TH style={{ minWidth: 80 }}>状态</TH>
                    <TH style={{ minWidth: 90 }}>操作</TH>
                  </tr>
                </THead>
                <TBody>
                  {filtered.map((d) => (
                    <TR key={d.code}>
                      <TD className="font-mono text-[12px]">{d.code}</TD>
                      <TD className="font-medium">{d.name}</TD>
                      <TD className="text-[12px] text-muted-foreground">
                        {d.aliases || "—"}
                      </TD>
                      <TD className="text-[12px]">{d.category || "—"}</TD>
                      <TD className="text-[12px]">{d.unit || "—"}</TD>
                      <TD className="font-mono text-[12px]">
                        {d.limit_value == null ? "—" : d.limit_value}
                      </TD>
                      <TD>
                        {d.is_forbidden ? (
                          <Badge tone="danger">
                            <ShieldAlert className="h-3 w-3" />
                            禁用药
                          </Badge>
                        ) : (
                          <Badge tone="info">常规限量</Badge>
                        )}
                      </TD>
                      <TD className="max-w-[220px] truncate text-[12px] text-muted-foreground">
                        {d.limit_basis || "—"}
                      </TD>
                      <TD className="text-[12px] text-muted-foreground">
                        {d.detection_method || "—"}
                      </TD>
                      <TD>
                        {d.enabled ? (
                          <Badge tone="done">启用</Badge>
                        ) : (
                          <Badge>停用</Badge>
                        )}
                      </TD>
                      <TD>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title="编辑"
                            onClick={() => openEdit(d)}
                            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {admin && (
                            <button
                              type="button"
                              title="删除"
                              onClick={() => setDeleting(d)}
                              className="rounded p-1 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-status-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      {/* ── 编辑弹窗 ── */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `编辑参数 · ${editing.name}` : "新增药物参数"}
        description={
          editing
            ? "修改限量值后建议执行一次「全量重判定」，让历史数据按新限量重新判定。"
            : "新增后模板、录入表单、判定与统计将同步生效。"
        }
        width="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>
              取消
            </Button>
            <Button onClick={onSave} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "保存修改" : "确认新增"}
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="参数编码" required>
            <Input
              value={form.code}
              disabled={Boolean(editing)}
              onChange={(e) =>
                setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))
              }
              placeholder="如 MG"
            />
          </FormField>
          <FormField label="参数名称" required>
            <Input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="如 孔雀石绿"
            />
          </FormField>
          <FormField label="别名" hint="导入表头可用别名，如「孔雀石绿（MC）」「MC」">
            <Input
              value={form.aliases}
              onChange={(e) =>
                setForm((p) => ({ ...p, aliases: e.target.value }))
              }
              placeholder="多个别名用顿号或逗号分隔"
            />
          </FormField>
          <FormField label="类别">
            <Input
              value={form.category}
              onChange={(e) =>
                setForm((p) => ({ ...p, category: e.target.value }))
              }
              placeholder="如 常用药残 / 禁用药物"
            />
          </FormField>
          <FormField label="计量单位">
            <Input
              value={form.unit}
              onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
              placeholder="μg/kg"
            />
          </FormField>
          <FormField label="限量值" hint="禁用药可留空">
            <Input
              type="number"
              step="any"
              value={form.limit_value}
              onChange={(e) =>
                setForm((p) => ({ ...p, limit_value: e.target.value }))
              }
            />
          </FormField>
          <FormField label="排序">
            <Input
              type="number"
              value={form.sort_order}
              onChange={(e) =>
                setForm((p) => ({ ...p, sort_order: e.target.value }))
              }
            />
          </FormField>
          <FormField label="检测方法">
            <Input
              value={form.detection_method}
              onChange={(e) =>
                setForm((p) => ({ ...p, detection_method: e.target.value }))
              }
              placeholder="如 LC-MS/MS"
            />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="限量依据" hint="写清标准来源，便于结果复核">
              <Textarea
                value={form.limit_basis}
                onChange={(e) =>
                  setForm((p) => ({ ...p, limit_basis: e.target.value }))
                }
                placeholder="如 GB 31650-2019 养殖水产品中禁用药物限量"
              />
            </FormField>
          </div>
          <div className="flex items-center gap-6 sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={form.is_forbidden}
                onChange={(e) =>
                  setForm((p) => ({ ...p, is_forbidden: e.target.checked }))
                }
                className="h-4 w-4 accent-[var(--brand)]"
              />
              <span>
                禁用药
                <span className="ml-1.5 text-[11.5px] text-muted-foreground">
                  检出即判定不合格并触发严重预警
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) =>
                  setForm((p) => ({ ...p, enabled: e.target.checked }))
                }
                className="h-4 w-4 accent-[var(--brand)]"
              />
              <span>
                启用
                <span className="ml-1.5 text-[11.5px] text-muted-foreground">
                  停用后不参与模板与判定
                </span>
              </span>
            </label>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        busy={busy}
        tone="danger"
        title="删除药物参数"
        confirmText="确认删除"
        message={
          <>
            确定删除参数{" "}
            <span className="font-medium text-foreground">{deleting?.name}</span>{" "}
            吗？历史数据中该参数的结果会保留，但不再参与判定与统计。
          </>
        }
      />
    </div>
  );
}

function FormField({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
        {label}
        {required && <span className="ml-0.5 text-status-danger">*</span>}
      </span>
      {children}
      {hint && (
        <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground/80">
          {hint}
        </span>
      )}
    </label>
  );
}

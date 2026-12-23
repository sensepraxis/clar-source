/**
 * 检测数据录入 / 编辑对话框。
 *
 * 药物列由**字典表**驱动 —— 每次打开都拉一次 `/drugs`，
 * 所以管理员新增的参数会立刻出现在录入表单里，无需改前端代码。
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Loader2, Save } from "lucide-react";

import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { createRecord, fetchDrugs, updateRecord } from "@/api";
import { ApiError } from "@/api/http";
import type { DetectionRecord, DrugItem, StageMeta } from "@/types";

interface FormState {
  record_no: string;
  sample_no: string;
  sample_name: string;
  sample_date: string;
  subject_name: string;
  species: string;
  origin: string;
  batch_no: string;
  quantity: string;
  quantity_unit: string;
  report_no: string;
  detector: string;
  remark: string;
}

const EMPTY: FormState = {
  record_no: "",
  sample_no: "",
  sample_name: "",
  sample_date: new Date().toISOString().slice(0, 10),
  subject_name: "",
  species: "",
  origin: "",
  batch_no: "",
  quantity: "",
  quantity_unit: "kg",
  report_no: "",
  detector: "",
  remark: "",
};

export function RecordDialog({
  open,
  onClose,
  stage,
  stageMeta,
  record,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  stage: string;
  stageMeta?: StageMeta;
  record?: DetectionRecord | null;
  onSaved?: () => void;
}) {
  const toast = useToast();
  const [drugs, setDrugs] = useState<DrugItem[]>([]);
  const [drugsLoading, setDrugsLoading] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [results, setResults] = useState<
    Record<string, { value: string; nd: boolean }>
  >({});
  const [busy, setBusy] = useState(false);

  /** 环节特有字段（导入模板里的业务列） */
  const extraColumns = useMemo(
    () => stageMeta?.import_extra_columns ?? [],
    [stageMeta],
  );

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setDrugsLoading(true);
    fetchDrugs()
      .then((list) => {
        if (!alive) return;
        setDrugs(list.filter((d) => d.enabled));
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setDrugsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (record) {
      setForm({
        record_no: record.record_no,
        sample_no: record.sample_no,
        sample_name: record.sample_name,
        sample_date: record.sample_date,
        subject_name: record.subject_name,
        species: record.species,
        origin: record.origin,
        batch_no: record.batch_no,
        quantity: record.quantity == null ? "" : String(record.quantity),
        quantity_unit: record.quantity_unit,
        report_no: record.report_no,
        detector: record.detector,
        remark: record.remark,
      });
      setExtras({ ...record.extras });
      const next: Record<string, { value: string; nd: boolean }> = {};
      for (const [code, entry] of Object.entries(record.drug_results ?? {})) {
        next[code] = {
          value: entry.nd || entry.value == null ? "" : String(entry.value),
          nd: Boolean(entry.nd),
        };
      }
      setResults(next);
    } else {
      setForm({ ...EMPTY, sample_date: new Date().toISOString().slice(0, 10) });
      setExtras({});
      setResults({});
    }
  }, [open, record]);

  function set<K extends keyof FormState>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function setDrug(code: string, value: string, nd: boolean) {
    setResults((prev) => ({ ...prev, [code]: { value, nd } }));
  }

  async function onSubmit() {
    if (busy) return;
    if (!form.sample_name.trim()) {
      toast.error("请填写样品名称");
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        ...form,
        stage,
        quantity: form.quantity === "" ? null : Number(form.quantity),
        drug_results: Object.fromEntries(
          Object.entries(results).map(([code, r]) => [
            code,
            { value: r.nd || r.value === "" ? null : Number(r.value), nd: r.nd },
          ]),
        ),
        extras,
      };
      if (record) {
        await updateRecord(record.id, payload);
        toast.success("已保存修改");
      } else {
        await createRecord(payload);
        toast.success("已新增检测数据", "系统已自动完成判定并扫描预警");
      }
      onSaved?.();
      onClose();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "保存失败";
      toast.error("保存失败", msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={record ? "编辑检测数据" : `新增${stageMeta?.short ?? ""}检测数据`}
      description={
        stageMeta
          ? `${stageMeta.description} · 药物列由字典表驱动，${
              drugsLoading ? "加载中…" : `共 ${drugs.length} 项`
            }`
          : undefined
      }
      width="max-w-4xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button onClick={onSubmit} disabled={busy}>
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {record ? "保存修改" : "确认新增"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* 基础字段 */}
        <section>
          <p className="mb-2.5 text-[12px] font-medium uppercase tracking-wider text-muted-foreground">
            基础信息
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="样品名称" required>
              <Input
                value={form.sample_name}
                onChange={(e) => set("sample_name", e.target.value)}
                placeholder="如：大黄鱼"
              />
            </Field>
            <Field label="抽样日期">
              <Input
                type="date"
                value={form.sample_date}
                onChange={(e) => set("sample_date", e.target.value)}
              />
            </Field>
            <Field label="被抽样单位">
              <Input
                value={form.subject_name}
                onChange={(e) => set("subject_name", e.target.value)}
                placeholder="不存在将自动建档"
              />
            </Field>
            <Field label="检测编号">
              <Input
                value={form.record_no}
                onChange={(e) => set("record_no", e.target.value)}
                placeholder="留空自动生成"
              />
            </Field>
            <Field label="样品编号">
              <Input
                value={form.sample_no}
                onChange={(e) => set("sample_no", e.target.value)}
              />
            </Field>
            <Field label="品种">
              <Input
                value={form.species}
                onChange={(e) => set("species", e.target.value)}
              />
            </Field>
            <Field label="产地">
              <Input
                value={form.origin}
                onChange={(e) => set("origin", e.target.value)}
              />
            </Field>
            <Field label="批次号">
              <Input
                value={form.batch_no}
                onChange={(e) => set("batch_no", e.target.value)}
              />
            </Field>
            <Field label="数量">
              <Input
                type="number"
                step="any"
                value={form.quantity}
                onChange={(e) => set("quantity", e.target.value)}
              />
            </Field>
            <Field label="数量单位">
              <Input
                value={form.quantity_unit}
                onChange={(e) => set("quantity_unit", e.target.value)}
              />
            </Field>
            <Field label="检测机构">
              <Input
                value={form.detector}
                onChange={(e) => set("detector", e.target.value)}
              />
            </Field>
            <Field label="报告编号">
              <Input
                value={form.report_no}
                onChange={(e) => set("report_no", e.target.value)}
              />
            </Field>
          </div>
        </section>

        {/* 环节特有字段 */}
        {extraColumns.length > 0 && (
          <section>
            <p className="mb-2.5 text-[12px] font-medium uppercase tracking-wider text-muted-foreground">
              {stageMeta?.short ?? ""}环节专属字段
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {extraColumns.map((col) => (
                <Field key={col} label={col}>
                  <Input
                    value={extras[col] ?? ""}
                    onChange={(e) =>
                      setExtras((prev) => ({ ...prev, [col]: e.target.value }))
                    }
                  />
                </Field>
              ))}
            </div>
          </section>
        )}

        {/* 药物结果 */}
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <p className="text-[12px] font-medium uppercase tracking-wider text-muted-foreground">
              药物检测结果
            </p>
            <span className="text-[11.5px] text-muted-foreground">
              留空 = 未检出 · 禁用药检出即判不合格
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {drugsLoading && drugs.length === 0 ? (
              <div className="col-span-full flex items-center gap-2 rounded-xl border border-dashed p-4 text-[12.5px] text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                正在读取药品字典…
              </div>
            ) : null}
            {drugs.map((d) => {
              const r = results[d.code] ?? { value: "", nd: true };
              return (
                <div
                  key={d.code}
                  className="rounded-xl border bg-muted/60 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12.5px] font-medium">
                      {d.name}
                    </span>
                    {d.is_forbidden ? (
                      <span className="shrink-0 rounded bg-status-danger/15 px-1.5 py-0.5 text-[10.5px] text-status-danger">
                        禁用药
                      </span>
                    ) : d.limit_value != null ? (
                      <span className="shrink-0 text-[10.5px] text-muted-foreground">
                        ≤{d.limit_value} {d.unit}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Input
                      type="number"
                      step="any"
                      className="h-8 flex-1"
                      placeholder={r.nd ? "未检出" : "0"}
                      value={r.nd ? "" : r.value}
                      disabled={r.nd}
                      onChange={(e) => setDrug(d.code, e.target.value, false)}
                    />
                    <label className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={r.nd}
                        onChange={(e) => setDrug(d.code, "", e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--brand)]"
                      />
                      未检出
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 备注 */}
        <section>
          <p className="mb-2.5 text-[12px] font-medium uppercase tracking-wider text-muted-foreground">
            备注
          </p>
          <Textarea
            value={form.remark}
            onChange={(e) => set("remark", e.target.value)}
            placeholder="补充说明、抽样依据等"
            className="min-h-[70px]"
          />
        </section>
      </div>
    </Dialog>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
        {label}
        {required && <span className="ml-0.5 text-status-danger">*</span>}
      </span>
      {children}
    </label>
  );
}

/**
 * 数据导入对话框 —— 模板说明 → 选择文件 → 预检 → 导入。
 *
 * 预检（`/import/preview`）会告诉用户：
 *   - 识别到多少行数据、多少个药物列；
 *   - 哪些列被识别成业务字段、哪些列没认出来（会被忽略）；
 *   - 让用户在真正写库之前先确认「列有没有对」。
 */
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from "lucide-react";

import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { fetchImportTemplate, importRecords, previewImport, downloadTemplate } from "@/api";
import { ApiError } from "@/api/http";
import { downloadBlob } from "@/lib/download";
import type { ImportPreview, ImportTemplate } from "@/types";

export function ImportDialog({
  open,
  onClose,
  stage,
  stageLabel,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  stage: string;
  stageLabel: string;
  onImported?: () => void;
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [template, setTemplate] = useState<ImportTemplate | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"pick" | "preview" | "done">("pick");

  // 打开时拉取模板结构（列跟着字典实时变化）
  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetchImportTemplate(stage)
      .then((t) => {
        if (alive) setTemplate(t);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open, stage]);

  function reset() {
    setFile(null);
    setPreview(null);
    setStep("pick");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function onPick(f: File | null) {
    if (!f) return;
    setFile(f);
    setBusy(true);
    try {
      const p = await previewImport(stage, f);
      setPreview(p);
      setStep("preview");
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "文件解析失败";
      toast.error("预检失败", msg);
      reset();
    } finally {
      setBusy(false);
    }
  }

  async function onImport() {
    if (!file) return;
    setBusy(true);
    try {
      const res = await importRecords(stage, file);
      setStep("done");
      toast.success(
        `导入完成：新增 ${res.inserted} 条`,
        res.skipped > 0 ? `跳过 ${res.skipped} 条` : undefined,
      );
      onImported?.();
      // 展示错误清单（有则停留以便查看）
      if (res.errors?.length) {
        toast.info(
          `导入过程中有 ${res.errors.length} 条提示`,
          res.errors.slice(0, 3).map((e) => e.message).join("；"),
        );
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "导入失败";
      toast.error("导入失败", msg);
    } finally {
      setBusy(false);
    }
  }

  async function onDownloadTemplate() {
    try {
      const tpl = await fetchImportTemplate(stage);
      setTemplate(tpl);
    } catch {
      /* 模板结构拉取失败不阻断下载 */
    }
    try {
      const { blob, filename } = await downloadTemplate(stage);
      downloadBlob(blob, filename);
      toast.success("模板已下载");
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "下载失败";
      toast.error("模板下载失败", msg);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title={`导入${stageLabel}检测数据`}
      description="模板列结构随药品字典实时变化，请使用最新模板填写。"
      width="max-w-3xl"
      footer={
        <>
          <Button
            variant="outline"
            onClick={onDownloadTemplate}
            disabled={busy}
          >
            <FileSpreadsheet className="h-4 w-4" />
            下载导入模板
          </Button>
          <div className="flex-1" />
          {step === "preview" && (
            <Button
              onClick={onImport}
              disabled={busy || !preview?.row_count}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              确认导入 {preview?.row_count ?? 0} 条
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              reset();
              onClose();
            }}
          >
            {step === "done" ? "关闭" : "取消"}
          </Button>
        </>
      }
    >
      {step === "done" ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-status-done/35 bg-status-done/8 px-6 py-10 text-center">
          <CheckCircle2 className="h-8 w-8 text-status-done" />
          <p className="mt-3 text-[14px] font-medium">导入完成</p>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            新增记录已进入数据库，并已自动完成判定与预警扫描。
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 模板说明 */}
          {template && (
            <div className="rounded-xl border bg-muted/30 p-3.5">
              <p className="text-[12.5px] font-medium">
                {template.stage_label}导入模板
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                {template.caliber.denominator}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {template.columns
                  .filter((c) => c.type === "drug")
                  .map((c) => (
                    <span
                      key={c.key}
                      className="rounded-md border border-border bg-muted px-1.5 py-0.5 text-[11px]"
                    >
                      {c.label}
                      {c.forbidden && (
                        <span className="ml-1 text-status-danger">禁</span>
                      )}
                      {!c.forbidden && c.limit != null && (
                        <span className="ml-1 text-muted-foreground">
                          ≤{c.limit}
                        </span>
                      )}
                    </span>
                  ))}
              </div>
              <ul className="mt-2.5 space-y-1 text-[11.5px] leading-relaxed text-muted-foreground">
                {template.instructions.map((t, i) => (
                  <li key={i}>· {t}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 文件选择 */}
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) onPick(f);
            }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors hover:border-brand/50 hover:bg-brand/5"
          >
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xlsm,.csv"
              className="hidden"
              onChange={(e) => onPick(e.target.files?.[0] ?? null)}
            />
            {busy && !preview ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-brand" />
                <p className="mt-2 text-[13px]">正在解析文件…</p>
              </>
            ) : (
              <>
                <Upload className="h-6 w-6 text-brand" />
                <p className="mt-2 text-[13px]">
                  点击选择，或把 Excel / CSV 文件拖到这里
                </p>
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  支持 .xlsx / .xlsm / .csv
                </p>
              </>
            )}
          </label>

          {/* 预检结果 */}
          {preview && (
            <div className="rounded-xl border p-3.5">
              <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
                <span>
                  文件：<span className="font-medium">{preview.filename}</span>
                </span>
                <span>
                  数据行：
                  <span className="font-mono font-medium">
                    {preview.row_count}
                  </span>
                </span>
                <span>
                  识别字段：
                  <span className="font-mono font-medium">
                    {preview.mapped_columns.length}
                  </span>
                </span>
                <span>
                  药物列：
                  <span className="font-mono font-medium">
                    {preview.drug_columns.length}
                  </span>
                </span>
              </div>

              {preview.drug_columns.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {preview.drug_columns.map((d) => (
                    <span
                      key={d.code}
                      className="rounded-md bg-brand/12 px-1.5 py-0.5 text-[11px] text-brand"
                    >
                      {d.name}
                    </span>
                  ))}
                </div>
              )}

              {preview.unknown_columns.length > 0 && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-status-warn/35 bg-status-warn/8 px-3 py-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-warn" />
                  <div className="min-w-0">
                    <p className="text-[12px] text-status-warn">
                      有 {preview.unknown_columns.length} 个列名未识别，导入时会被忽略
                    </p>
                    <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                      {preview.unknown_columns.join("、")}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

/** 供外部触发的「下载模板」按钮 */
export function TemplateHint({
  stage,
  stageLabel,
}: {
  stage: string;
  stageLabel: string;
}) {
  const toast = useToast();
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          const { blob, filename } = await downloadTemplate(stage);
          downloadBlob(blob, filename);
          toast.success("模板已下载", `${stageLabel}导入模板`);
        } catch {
          toast.error("模板下载失败");
        }
      }}
    >
      <FileSpreadsheet className="h-3.5 w-3.5" />
      模板
    </Button>
  );
}

export { X };

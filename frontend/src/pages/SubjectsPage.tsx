/**
 * 主体目录 —— 被抽样单位与生产流通主体。
 *
 * 主体是「检测数据 — 主体信息 — 生产流通路径」三段里的中间那段：
 * 检测记录挂在主体上，溯源链路串的是记录，但追溯结论落到主体（谁的问题）。
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Badge, JudgementBadge } from "@/components/ui/badge";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { EmptyState, Pagination, StatCard, Tabs } from "@/components/ui/stat-card";
import { BarChart } from "@/components/charts/chart-kit";
import { useToast } from "@/components/ui/toast";
import {
  createSubject,
  deleteSubject,
  fetchSubject,
  fetchSubjects,
  updateSubject,
} from "@/api";
import { ApiError } from "@/api/http";
import { num, shortDate } from "@/lib/format";
import { useMeta } from "@/lib/meta";
import { isAdmin } from "@/lib/auth";
import type { DetectionRecord, Subject, SubjectList } from "@/types";

const PAGE_SIZE = 20;

interface SubjectForm {
  name: string;
  subject_type: string;
  credit_code: string;
  region: string;
  address: string;
  contact: string;
  phone: string;
  chain_name: string;
  chain_role: string;
  remark: string;
}

const EMPTY: SubjectForm = {
  name: "",
  subject_type: "养殖户",
  credit_code: "",
  region: "",
  address: "",
  contact: "",
  phone: "",
  chain_name: "",
  chain_role: "",
  remark: "",
};

export default function SubjectsPage() {
  const toast = useToast();
  const { meta } = useMeta();
  const admin = isAdmin();

  const [data, setData] = useState<SubjectList | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [subjectType, setSubjectType] = useState("");
  const [chainName, setChainName] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [form, setForm] = useState<SubjectForm>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Subject | null>(null);

  const [detail, setDetail] = useState<Subject | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSubjects({
        keyword,
        subject_type: subjectType,
        chain_name: chainName,
        page,
        page_size: PAGE_SIZE,
      });
      setData(res);
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "主体加载失败";
      toast.error("加载失败", msg);
    } finally {
      setLoading(false);
    }
  }, [keyword, subjectType, chainName, page, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openDetail(s: Subject) {
    try {
      const res = await fetchSubject(s.id);
      setDetail(res);
    } catch {
      toast.error("详情加载失败");
    }
  }

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY });
    setFormOpen(true);
  }

  function openEdit(s: Subject) {
    setEditing(s);
    setForm({
      name: s.name,
      subject_type: s.subject_type,
      credit_code: s.credit_code ?? "",
      region: s.region ?? "",
      address: s.address ?? "",
      contact: s.contact ?? "",
      phone: s.phone ?? "",
      chain_name: s.chain_name ?? "",
      chain_role: s.chain_role ?? "",
      remark: s.remark ?? "",
    });
    setFormOpen(true);
  }

  async function onSave() {
    if (busy) return;
    if (!form.name.trim()) {
      toast.error("请填写主体名称");
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await updateSubject(editing.id, { ...form });
        toast.success("已保存");
      } else {
        await createSubject({ ...form });
        toast.success("已新增主体");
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
      await deleteSubject(deleting.id);
      toast.success("已删除主体");
      setDeleting(null);
      void load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "删除失败";
      toast.error("删除失败", msg);
    } finally {
      setBusy(false);
    }
  }

  const items = data?.items ?? [];
  const totalRecords = items.reduce((s, x) => s + (x.record_count ?? 0), 0);
  const totalFailed = items.reduce((s, x) => s + (x.failed_count ?? 0), 0);

  /** 按环节分布 */
  const stageDistribution = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of items) {
      const key = s.stage_label || s.stage || "未知";
      map.set(key, (map.get(key) ?? 0) + (s.record_count ?? 0));
    }
    return [...map.entries()].map(([name, value]) => ({ name, value }));
  }, [items]);

  return (
    <div className="space-y-4">
      {/* ── KPI ── */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="主体总数"
          value={num(data?.total ?? 0)}
          unit="家"
          icon={<Building2 className="h-4 w-4" />}
        />
        <StatCard
          label="本页检测批次"
          value={num(totalRecords)}
          unit="条"
          tone="info"
        />
        <StatCard
          label="本页不合格批次"
          value={num(totalFailed)}
          unit="条"
          tone={totalFailed > 0 ? "danger" : "done"}
        />
        <StatCard
          label="产业链条"
          value={num(data?.chains.length ?? 0)}
          unit="条"
          hint="按产业链归组，便于按链条核查"
        />
      </div>

      {/* ── 筛选 + 列表 ── */}
      <Card>
        <CardHeader>
          <CardTitle>主体名录</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
                placeholder="搜索名称 / 区域 / 联系人"
                className="h-8 w-[220px] pl-8"
              />
            </div>
            <Select
              value={subjectType}
              onChange={(e) => {
                setSubjectType(e.target.value);
                setPage(1);
              }}
              className="h-8 w-[130px]"
            >
              <option value="">全部类型</option>
              {(data?.subject_types ?? meta.subject_types).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
            <Select
              value={chainName}
              onChange={(e) => {
                setChainName(e.target.value);
                setPage(1);
              }}
              className="h-8 w-[160px]"
            >
              <option value="">全部产业链</option>
              {(data?.chains ?? []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw
                className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
              />
              刷新
            </Button>
            {admin && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                新增主体
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              加载中…
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              title="没有匹配的主体"
              description="导入检测数据时填写的「被抽样单位名称」会自动建档，也可以在此手动新增。"
              action={
                admin ? (
                  <Button size="sm" onClick={openCreate}>
                    <Plus className="h-3.5 w-3.5" />
                    新增主体
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((s) => (
                  <div
                    key={s.id}
                    className="group rounded-xl border bg-muted/60 p-3.5 transition-colors hover:border-brand/35"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void openDetail(s)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-[13.5px] font-medium transition-colors group-hover:text-brand">
                          {s.name}
                        </p>
                        <p className="mt-1 flex items-center gap-1 text-[11.5px] text-muted-foreground">
                          <MapPin className="h-3 w-3" />
                          {s.region || "未填写区域"}
                          {s.contact ? ` · ${s.contact}` : ""}
                        </p>
                      </button>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {admin && (
                          <button
                            type="button"
                            title="编辑"
                            onClick={() => openEdit(s)}
                            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {admin && (
                          <button
                            type="button"
                            title="删除"
                            onClick={() => setDeleting(s)}
                            className="rounded p-1 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-status-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone="info">{s.subject_type}</Badge>
                      {s.chain_name && <Badge>{s.chain_name}</Badge>}
                      {s.chain_role && (
                        <span className="text-[11px] text-muted-foreground">
                          {s.chain_role}
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t pt-2.5 text-[11.5px] text-muted-foreground">
                      <span>
                        检测{" "}
                        <span className="font-mono text-foreground">
                          {s.record_count ?? 0}
                        </span>{" "}
                        条
                      </span>
                      <span
                        className={
                          (s.failed_count ?? 0) > 0
                            ? "text-status-danger"
                            : "text-status-done"
                        }
                      >
                        不合格 {s.failed_count ?? 0} 条
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <Pagination
                page={data?.page ?? 1}
                pageSize={PAGE_SIZE}
                total={data?.total ?? 0}
                onPage={setPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* ── 环节分布 ── */}
      {stageDistribution.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>本页主体的检测数据环节分布</CardTitle>
          </CardHeader>
          <CardContent>
            <BarChart
              horizontal
              labels={stageDistribution.map((s) => s.name)}
              values={stageDistribution.map((s) => s.value)}
              valueSuffix=" 条"
              height={Math.max(110, stageDistribution.length * 26)}
            />
          </CardContent>
        </Card>
      )}

      {/* ── 编辑弹窗 ── */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `编辑主体 · ${editing.name}` : "新增主体"}
        description="主体信息用于检测数据归属与溯源结论落地。"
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
          <FormField label="主体名称" required>
            <Input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="如：宁德大黄鱼养殖基地"
            />
          </FormField>
          <FormField label="主体类型">
            <Select
              value={form.subject_type}
              onChange={(e) =>
                setForm((p) => ({ ...p, subject_type: e.target.value }))
              }
            >
              {(meta.subject_types ?? []).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="统一社会信用代码">
            <Input
              value={form.credit_code}
              onChange={(e) =>
                setForm((p) => ({ ...p, credit_code: e.target.value }))
              }
            />
          </FormField>
          <FormField label="所在区域">
            <Input
              value={form.region}
              onChange={(e) => setForm((p) => ({ ...p, region: e.target.value }))}
              placeholder="如：福建宁德"
            />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="详细地址">
              <Input
                value={form.address}
                onChange={(e) =>
                  setForm((p) => ({ ...p, address: e.target.value }))
                }
              />
            </FormField>
          </div>
          <FormField label="联系人">
            <Input
              value={form.contact}
              onChange={(e) => setForm((p) => ({ ...p, contact: e.target.value }))}
            />
          </FormField>
          <FormField label="联系电话">
            <Input
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
            />
          </FormField>
          <FormField label="所属产业链" hint="用于按链条分组核查">
            <Input
              value={form.chain_name}
              onChange={(e) =>
                setForm((p) => ({ ...p, chain_name: e.target.value }))
              }
              placeholder="如：宁德大黄鱼产业链"
            />
          </FormField>
          <FormField label="产业链角色">
            <Input
              value={form.chain_role}
              onChange={(e) =>
                setForm((p) => ({ ...p, chain_role: e.target.value }))
              }
              placeholder="如：养殖基地"
            />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="备注">
              <Textarea
                value={form.remark}
                onChange={(e) =>
                  setForm((p) => ({ ...p, remark: e.target.value }))
                }
              />
            </FormField>
          </div>
        </div>
      </Dialog>

      {/* ── 主体详情 ── */}
      <Dialog
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.name ?? "主体详情"}
        description={
          detail
            ? `${detail.subject_type}${detail.region ? ` · ${detail.region}` : ""}`
            : undefined
        }
        width="max-w-3xl"
      >
        {detail && (
          <div className="space-y-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <InfoRow label="统一社会信用代码" value={detail.credit_code} />
              <InfoRow label="所在区域" value={detail.region} />
              <InfoRow label="详细地址" value={detail.address} />
              <InfoRow
                label="联系方式"
                value={
                  detail.contact
                    ? `${detail.contact}${detail.phone ? ` · ${detail.phone}` : ""}`
                    : ""
                }
              />
              <InfoRow label="所属产业链" value={detail.chain_name} />
              <InfoRow label="产业链角色" value={detail.chain_role} />
            </div>

            <div>
              <Tabs
                active="records"
                onChange={() => undefined}
                tabs={[
                  { key: "records", label: "检测历史", count: detail.records?.length },
                ]}
                className="w-fit"
              />
              {(detail.records ?? []).length === 0 ? (
                <p className="py-8 text-center text-[12.5px] text-muted-foreground">
                  该主体暂无检测记录
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {(detail.records ?? []).map((r: DetectionRecord) => (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/60 px-3.5 py-2.5"
                    >
                      <span className="font-mono text-[11.5px] text-muted-foreground">
                        {r.record_no}
                      </span>
                      <span className="text-[12.5px]">{r.sample_name}</span>
                      <span className="text-[11.5px] text-muted-foreground">
                        {shortDate(r.sample_date)}
                      </span>
                      <JudgementBadge judgement={r.judgement} />
                      <span className="ml-auto text-[11px] text-muted-foreground">
                        {r.detector || "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        busy={busy}
        tone="danger"
        title="删除主体"
        confirmText="确认删除"
        message={
          <>
            确定删除主体{" "}
            <span className="font-medium text-foreground">{deleting?.name}</span>{" "}
            吗？该主体下的检测记录会保留，但不再归属到任何主体。
          </>
        }
      />
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value?: string }) {
  return (
    <div className="rounded-lg border bg-muted/25 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-[12.5px]">{value || "—"}</p>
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
        <span className="mt-1 block text-[11px] text-muted-foreground/80">
          {hint}
        </span>
      )}
    </label>
  );
}

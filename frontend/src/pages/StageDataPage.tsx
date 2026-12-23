/**
 * 五环节数据管理页 —— 每个环节一张独立列表、一套独立模板、一套独立口径。
 *
 * 页面结构：
 *   1. 环节切换（苗种 / 养殖 / 加工 / 贮运 / 市场）
 *   2. 口径卡 —— 明确写出该环节的「分母定义」与关键指标，避免口径歧义
 *   3. 筛选栏 + 导入 / 模板 / 导出 / 新增
 *   4. 宽表 —— 基础列 + 字典驱动的药物列
 *   5. 统计区 —— 该环节的趋势、风险构成、超标参数排行、品种/区域分布
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Badge, JudgementBadge, RiskBadge } from "@/components/ui/badge";
import { EmptyState, Pagination, StatCard } from "@/components/ui/stat-card";
import { Table, TBody, TD, TH, THead, TR, TableWrap } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import {
  AreaChart,
  BarChart,
  DonutChart,
  LineChart,
  MiniBar,
} from "@/components/charts/chart-kit";
import { ImportDialog } from "@/components/workbench/ImportDialog";
import { RecordDialog } from "@/components/workbench/RecordDialog";
import {
  deleteRecord,
  exportRecords,
  fetchDrugs,
  fetchRecords,
  fetchStageStats,
} from "@/api";
import { ApiError } from "@/api/http";
import { downloadBlob } from "@/lib/download";
import { monthLabel, num, pct, shortDate } from "@/lib/format";
import { useMeta } from "@/lib/meta";
import { isAdmin } from "@/lib/auth";
import type {
  DetectionRecord,
  DrugItem,
  Paged,
  StageStats,
} from "@/types";

const PAGE_SIZE = 20;

export default function StageDataPage() {
  const { stage = "seedling" } = useParams<{ stage: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const { stages, stageMap, loading: metaLoading } = useMeta();

  const [data, setData] = useState<Paged<DetectionRecord> | null>(null);
  const [stats, setStats] = useState<StageStats | null>(null);
  const [drugs, setDrugs] = useState<DrugItem[]>([]);
  const [loading, setLoading] = useState(false);

  // 筛选条件
  const [keyword, setKeyword] = useState("");
  const [judgement, setJudgement] = useState("");
  const [riskLevel, setRiskLevel] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  // 弹窗
  const [importOpen, setImportOpen] = useState(false);
  const [recordOpen, setRecordOpen] = useState(false);
  const [editing, setEditing] = useState<DetectionRecord | null>(null);
  const [deleting, setDeleting] = useState<DetectionRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const meta = stageMap[stage];
  const admin = isAdmin();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, st] = await Promise.all([
        fetchRecords({
          stage,
          keyword,
          judgement,
          risk_level: riskLevel,
          date_from: dateFrom,
          date_to: dateTo,
          page,
          page_size: PAGE_SIZE,
        }),
        fetchStageStats(stage),
      ]);
      setData(list);
      setStats(st);
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "数据加载失败";
      toast.error("加载失败", msg);
    } finally {
      setLoading(false);
    }
  }, [stage, keyword, judgement, riskLevel, dateFrom, dateTo, page, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    fetchDrugs()
      .then((list) => setDrugs(list.filter((d) => d.enabled)))
      .catch(() => undefined);
  }, []);

  // 切换环节时重置筛选
  useEffect(() => {
    setPage(1);
    setKeyword("");
    setJudgement("");
    setRiskLevel("");
    setDateFrom("");
    setDateTo("");
  }, [stage]);

  const stageIndex = stages.findIndex((s) => s.key === stage);
  const prevStage = stageIndex > 0 ? stages[stageIndex - 1] : null;
  const nextStage =
    stageIndex >= 0 && stageIndex < stages.length - 1 ? stages[stageIndex + 1] : null;

  /** 宽表列：基础列 + 药物列 */
  const columns = useMemo<{
    key: string;
    label: string;
    w: number;
    unit?: string;
    forbidden?: boolean;
    limit?: number | null;
  }[]>(() => {
    const base = [
      { key: "record_no", label: "检测编号", w: 150 },
      { key: "sample_name", label: "样品名称", w: 130 },
      { key: "sample_date", label: "抽样日期", w: 105 },
      { key: "subject_name", label: "被抽样单位", w: 170 },
      { key: "species", label: "品种", w: 100 },
      { key: "batch_no", label: "批次号", w: 120 },
    ];
    const drugCols = drugs.map((d) => ({
      key: `drug:${d.code}`,
      label: d.name,
      w: 120,
      unit: d.unit,
      forbidden: Boolean(d.is_forbidden),
      limit: d.limit_value,
    }));
    const tail = [
      { key: "judgement", label: "判定", w: 88 },
      { key: "risk_level", label: "风险", w: 88 },
    ];
    return [...base, ...drugCols, ...tail];
  }, [drugs]);

  async function onExport() {
    try {
      const { blob, filename } = await exportRecords(stage);
      downloadBlob(blob, filename);
      toast.success("导出完成");
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "导出失败";
      toast.error("导出失败", msg);
    }
  }

  async function onDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await deleteRecord(deleting.id);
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

  function resetFilters() {
    setKeyword("");
    setJudgement("");
    setRiskLevel("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  const hasFilter =
    Boolean(keyword) ||
    Boolean(judgement) ||
    Boolean(riskLevel) ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  if (!meta) {
    // 元信息还没加载完时不要误报「环节不存在」——等加载完成再判断
    if (metaLoading) {
      return (
        <div className="space-y-3">
          <div className="h-7 w-48 animate-pulse rounded-lg bg-card" />
          <div className="h-24 animate-pulse rounded-xl bg-card" />
          <div className="h-64 animate-pulse rounded-xl bg-card" />
        </div>
      );
    }
    return (
      <EmptyState
        title="环节不存在"
        description="请从左侧导航选择一个监测环节。"
      />
    );
  }

  const metrics = stats?.metrics ?? {};

  return (
    <div className="space-y-4">
      {/* ── 环节切换 ── */}
      <div className="flex flex-wrap items-center gap-2">
        {stages.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => navigate(`/app/stage/${s.key}`)}
            className={
              s.key === stage
                ? "inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-[13px] font-medium transition-colors"
                : "inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3.5 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            }
            style={
              s.key === stage
                ? {
                    borderColor: `${s.color}66`,
                    background: `${s.color}1f`,
                    color: s.color,
                  }
                : undefined
            }
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: s.color }}
            />
            {s.label}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon"
            disabled={!prevStage}
            onClick={() => prevStage && navigate(`/app/stage/${prevStage.key}`)}
            title="上一环节"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            disabled={!nextStage}
            onClick={() => nextStage && navigate(`/app/stage/${nextStage.key}`)}
            title="下一环节"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* ── 口径卡 ── */}
      <Card>
        <CardHeader>
          <CardTitle>
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: meta.color }}
            />
            {meta.label} · 统计口径
          </CardTitle>
          <span className="text-[12px] text-muted-foreground">
            {meta.description}
          </span>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)]">
            <div className="rounded-xl border bg-muted/25 p-3.5">
              <p className="text-[11.5px] uppercase tracking-wider text-muted-foreground">
                分母定义
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed">
                {meta.stat_caliber.denominator}
              </p>
              <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
                {meta.stat_caliber.summary}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {meta.stat_caliber.metrics.map((m) => (
                <div
                  key={m.key}
                  className="rounded-xl border bg-muted/25 p-3.5"
                >
                  <p className="truncate text-[11.5px] text-muted-foreground">
                    {m.label}
                  </p>
                  <p className="mt-1.5 text-[20px] font-semibold leading-none tabular-nums">
                    {metrics[m.key] ?? "—"}
                    <span className="ml-1 text-[11.5px] font-normal text-muted-foreground">
                      {m.unit}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── KPI ── */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="检测批次"
          value={num(metrics.total ?? 0)}
          unit="条"
          hint={`合格 ${num(metrics.passed ?? 0)} · 不合格 ${num(
            metrics.failed ?? 0,
          )}`}
        />
        <StatCard
          label="批次合格率"
          value={pct(metrics.batch_pass_rate ?? 0)}
          tone="done"
          hint="按本环节口径计算"
        />
        <StatCard
          label="禁用药检出率"
          value={pct(metrics.forbidden_rate ?? 0)}
          tone={(metrics.forbidden_rate ?? 0) > 0 ? "danger" : "default"}
          hint="检出禁用药的批次占比"
        />
        <StatCard
          label="平均超标倍数"
          value={num(metrics.avg_exceed ?? 0, 2)}
          unit="倍"
          tone="warn"
          hint="超标项目相对限量的倍数均值"
        />
      </div>

      {/* ── 工具栏 ── */}
      <Card>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
                placeholder="搜索检测编号 / 样品 / 单位 / 品种"
                className="h-8 pl-8"
              />
            </div>

            <Select
              value={judgement}
              onChange={(e) => {
                setJudgement(e.target.value);
                setPage(1);
              }}
              className="h-8 w-[120px]"
            >
              <option value="">全部判定</option>
              <option value="合格">合格</option>
              <option value="不合格">不合格</option>
              <option value="未判定">未判定</option>
            </Select>

            <Select
              value={riskLevel}
              onChange={(e) => {
                setRiskLevel(e.target.value);
                setPage(1);
              }}
              className="h-8 w-[120px]"
            >
              <option value="">全部风险</option>
              <option value="normal">正常</option>
              <option value="watch">关注</option>
              <option value="warn">预警</option>
              <option value="severe">严重</option>
            </Select>

            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="h-8 w-[140px]"
            />
            <span className="text-[12px] text-muted-foreground">至</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="h-8 w-[140px]"
            />

            {hasFilter && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <X className="h-3.5 w-3.5" />
                清除
              </Button>
            )}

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

            <div className="flex-1" />

            <Button variant="outline" size="sm" onClick={onExport}>
              <Download className="h-3.5 w-3.5" />
              导出
            </Button>
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
              <Upload className="h-3.5 w-3.5" />
              导入
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setRecordOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              新增
            </Button>
          </div>

          {stats && stats.exceed_rank.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t pt-3">
              <Filter className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-[12px] text-muted-foreground">
                超标参数：
              </span>
              {stats.exceed_rank.slice(0, 6).map((r) => {
                const drug = drugs.find((d) => d.code === r.code);
                return (
                  <Badge key={r.code} tone="warn">
                    {drug?.name ?? r.code} × {r.count}
                  </Badge>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── 宽表 ── */}
      <Card>
        <CardHeader>
          <CardTitle>检测数据宽表</CardTitle>
          <span className="text-[12px] text-muted-foreground">
            共 {num(data?.total ?? 0)} 条 · 药物列由字典表驱动（
            {drugs.length} 项）
          </span>
        </CardHeader>
        <CardContent className="p-0">
          {!data || data.items.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="暂无检测数据"
                description="可以手动新增一条，或下载模板后批量导入。"
                action={
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => setImportOpen(true)}>
                      <Upload className="h-3.5 w-3.5" />
                      批量导入
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(null);
                        setRecordOpen(true);
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      手动新增
                    </Button>
                  </div>
                }
              />
            </div>
          ) : (
            <>
              <TableWrap>
                <Table>
                  <THead>
                    <tr>
                      {columns.map((c) => (
                        <TH key={c.key} style={{ minWidth: c.w }}>
                          {c.label}
                          {c.forbidden && (
                            <span className="ml-1 text-[10px] text-status-danger">
                              禁
                            </span>
                          )}
                          {!c.forbidden && c.limit != null && (
                            <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                              ≤{c.limit}
                            </span>
                          )}
                        </TH>
                      ))}
                      <TH style={{ minWidth: 90 }}>操作</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {data.items.map((r) => (
                      <TR
                        key={r.id}
                        className={
                          r.risk_level === "severe"
                            ? "row-danger"
                            : r.risk_level === "warn"
                              ? "row-warn"
                              : undefined
                        }
                      >
                        <TD className="font-mono text-[12px]">
                          {r.record_no}
                        </TD>
                        <TD>{r.sample_name || "—"}</TD>
                        <TD className="whitespace-nowrap">
                          {shortDate(r.sample_date)}
                        </TD>
                        <TD className="max-w-[180px] truncate">
                          {r.subject_name || "—"}
                        </TD>
                        <TD>{r.species || "—"}</TD>
                        <TD className="font-mono text-[12px]">
                          {r.batch_no || "—"}
                        </TD>
                        {drugs.map((d) => {
                          const entry = r.drug_results?.[d.code];
                          if (!entry) {
                            return (
                              <TD
                                key={d.code}
                                className="text-center text-muted-foreground"
                              >
                                —
                              </TD>
                            );
                          }
                          if (entry.nd) {
                            return (
                              <TD
                                key={d.code}
                                className="text-center text-[12px] text-muted-foreground"
                              >
                                未检出
                              </TD>
                            );
                          }
                          const exceed =
                            (d.is_forbidden && Number(entry.value) > 0) ||
                            (d.limit_value != null &&
                              Number(entry.value) > Number(d.limit_value));
                          return (
                            <TD
                              key={d.code}
                              className={
                                exceed
                                  ? "text-center font-mono text-[12px] font-medium text-status-danger"
                                  : "text-center font-mono text-[12px]"
                              }
                            >
                              {entry.value}
                              {d.unit && (
                                <span className="ml-0.5 text-[10px] font-normal text-muted-foreground">
                                  {d.unit}
                                </span>
                              )}
                            </TD>
                          );
                        })}
                        <TD>
                          <JudgementBadge judgement={r.judgement} />
                        </TD>
                        <TD>
                          <RiskBadge level={r.risk_level} />
                        </TD>
                        <TD>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="编辑"
                              onClick={() => {
                                setEditing(r);
                                setRecordOpen(true);
                              }}
                              className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {admin && (
                              <button
                                type="button"
                                title="删除"
                                onClick={() => setDeleting(r)}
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
              <div className="px-5 py-3.5">
                <Pagination
                  page={data.page}
                  pageSize={data.page_size}
                  total={data.total}
                  onPage={setPage}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* ── 统计区 ── */}
      {stats && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>合格率走势</CardTitle>
              <span className="text-[12px] text-muted-foreground">
                按本环节口径
              </span>
            </CardHeader>
            <CardContent>
              <LineChart
                labels={stats.trend.map((t) => monthLabel(t.month))}
                series={[
                  {
                    name: "合格率",
                    color: meta.color,
                    values: stats.trend.map((t) => t.pass_rate),
                    area: true,
                  },
                ]}
                height={220}
                yMax={100}
                formatValue={(v) => `${v}%`}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>检测量走势</CardTitle>
            </CardHeader>
            <CardContent>
              <AreaChart
                labels={stats.trend.map((t) => monthLabel(t.month))}
                series={[
                  {
                    name: "检测批次",
                    color: meta.color,
                    values: stats.trend.map((t) => t.total),
                  },
                  {
                    name: "不合格",
                    color: "#dc2626",
                    values: stats.trend.map((t) => t.failed),
                  },
                ]}
                height={220}
                stacked
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>风险等级构成</CardTitle>
            </CardHeader>
            <CardContent>
              <DonutChart
                items={stats.risk_distribution.map((r) => ({
                  name: r.label,
                  value: r.count,
                  color: r.color,
                }))}
                centerValue={String(stats.metrics.total ?? 0)}
                centerLabel="检测批次"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>超标参数排行</CardTitle>
            </CardHeader>
            <CardContent>
              {stats.exceed_rank.length === 0 ? (
                <p className="py-10 text-center text-[12.5px] text-muted-foreground">
                  该环节暂无超标记录
                </p>
              ) : (
                <BarChart
                  horizontal
                  labels={stats.exceed_rank.map(
                    (r) => drugs.find((d) => d.code === r.code)?.name ?? r.code,
                  )}
                  values={stats.exceed_rank.map((r) => r.count)}
                  colors={stats.exceed_rank.map(() => meta.color)}
                  valueSuffix=" 次"
                  height={Math.max(120, stats.exceed_rank.length * 26)}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>品种分布</CardTitle>
            </CardHeader>
            <CardContent>
              <BarChart
                horizontal
                labels={stats.species_distribution.map((s) => s.name)}
                values={stats.species_distribution.map((s) => s.value)}
                valueSuffix=" 条"
                height={Math.max(110, stats.species_distribution.length * 26)}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>产地 / 区域分布</CardTitle>
            </CardHeader>
            <CardContent>
              {stats.region_distribution.length === 0 ? (
                <p className="py-10 text-center text-[12.5px] text-muted-foreground">
                  暂无产地数据
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {stats.region_distribution.map((r) => {
                    const max = Math.max(
                      ...stats.region_distribution.map((x) => x.value),
                    );
                    return (
                      <li key={r.name} className="flex items-center gap-3">
                        <span className="min-w-0 flex-1 truncate text-[12.5px]">
                          {r.name}
                        </span>
                        <MiniBar
                          value={r.value}
                          max={max}
                          color={meta.color}
                          width={110}
                        />
                        <span className="w-10 shrink-0 text-right font-mono text-[12px]">
                          {r.value}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ── 弹窗 ── */}
      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        stage={stage}
        stageLabel={meta.label}
        onImported={() => void load()}
      />

      <RecordDialog
        open={recordOpen}
        onClose={() => {
          setRecordOpen(false);
          setEditing(null);
        }}
        stage={stage}
        stageMeta={meta}
        record={editing}
        onSaved={() => void load()}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        busy={busy}
        tone="danger"
        title="删除检测数据"
        confirmText="确认删除"
        message={
          <>
            确定要删除检测记录{" "}
            <span className="font-mono text-foreground">
              {deleting?.record_no}
            </span>{" "}
            吗？该操作不可撤销。
          </>
        }
      />
    </div>
  );
}

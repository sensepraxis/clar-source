/**
 * 溯源追踪页 —— 本产品最核心的一页。
 *
 * 三个标签页：
 *   1. **逆向追踪**：从市场端回溯到苗种端，链上标注每个环节的检测结果；
 *   2. **候选关联**：规则跑出来的候选对，管理员确认后才成为数据链；
 *   3. **关联管理**：已建立的链路，可解除关联（写入日志）+ 操作日志。
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Check,
  GitBranch,
  History,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  TriangleAlert,
  Unlink,
  X,
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Badge, JudgementBadge, RiskBadge } from "@/components/ui/badge";
import { EmptyState, Pagination, Tabs } from "@/components/ui/stat-card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  confirmTraceLink,
  createTraceLink,
  fetchCandidates,
  fetchLinks,
  fetchMarketEntries,
  fetchTraceLogs,
  fetchTracePath,
  rejectTraceLink,
  unlinkTrace,
} from "@/api";
import { ApiError } from "@/api/http";
import { shortTime } from "@/lib/format";
import { useMeta } from "@/lib/meta";
import { isAdmin } from "@/lib/auth";
import type {
  CandidateResult,
  Paged,
  TraceCandidate,
  TraceLink,
  TraceLog,
  TracePath,
  TraceRecordView,
} from "@/types";

type TabKey = "path" | "candidates" | "links" | "logs";

export default function TracePage() {
  const toast = useToast();
  const { stages, stageMap, stageOrder } = useMeta();
  const [params, setParams] = useSearchParams();
  const admin = isAdmin();

  const [tab, setTab] = useState<TabKey>("path");

  // ── 逆向追踪 ──
  const [recordId, setRecordId] = useState<string>(
    params.get("record") ?? "",
  );
  const [marketEntries, setMarketEntries] = useState<
    Paged<TraceRecordView> | null
  >(null);  const [path, setPath] = useState<TracePath | null>(null);
  const [pathLoading, setPathLoading] = useState(false);

  // ── 候选 ──
  const [candidates, setCandidates] = useState<CandidateResult | null>(null);
  const [candStage, setCandStage] = useState("");
  const [candLoading, setCandLoading] = useState(false);
  const [rejecting, setRejecting] = useState<TraceCandidate | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  // ── 关联 ──
  const [links, setLinks] = useState<Paged<TraceLink> | null>(null);
  const [linkStatus, setLinkStatus] = useState("");
  const [linkPage, setLinkPage] = useState(1);
  const [unlinking, setUnlinking] = useState<TraceLink | null>(null);
  const [unlinkNote, setUnlinkNote] = useState("");

  // ── 日志 ──
  const [logs, setLogs] = useState<Paged<TraceLog> | null>(null);
  const [logPage, setLogPage] = useState(1);

  const [busy, setBusy] = useState(false);

  // ── 载入市场端入口 ──
  useEffect(() => {
    fetchMarketEntries()
      .then((res) =>
        setMarketEntries(res as unknown as Paged<TraceRecordView>),
      )
      .catch(() => undefined);
  }, []);

  // ── 载入路径 ──
  const loadPath = useCallback(
    async (id: string) => {
      if (!id) {
        setPath(null);
        return;
      }
      setPathLoading(true);
      try {
        const res = await fetchTracePath(Number(id));
        setPath(res);
      } catch (err) {
        const msg = err instanceof ApiError ? err.detail : "路径加载失败";
        toast.error("追踪失败", msg);
        setPath(null);
      } finally {
        setPathLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void loadPath(recordId);
  }, [recordId, loadPath]);

  // ── 载入候选 ──
  const loadCandidates = useCallback(async () => {
    setCandLoading(true);
    try {
      const res = await fetchCandidates({ from_stage: candStage, limit: 100 });
      setCandidates(res);
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "候选加载失败";
      toast.error("加载失败", msg);
    } finally {
      setCandLoading(false);
    }
  }, [candStage, toast]);

  useEffect(() => {
    void loadCandidates();
  }, [loadCandidates]);

  // ── 载入关联 ──
  const loadLinks = useCallback(async () => {
    try {
      const res = await fetchLinks({
        status: linkStatus,
        page: linkPage,
        page_size: 15,
      });
      setLinks(res);
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "关联加载失败";
      toast.error("加载失败", msg);
    }
  }, [linkStatus, linkPage, toast]);

  useEffect(() => {
    void loadLinks();
  }, [loadLinks]);

  // ── 载入日志 ──
  const loadLogs = useCallback(async () => {
    try {
      const res = await fetchTraceLogs({ page: logPage, page_size: 20 });
      setLogs(res);
    } catch {
      /* 日志加载失败不阻塞主流程 */
    }
  }, [logPage]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  // ── 操作 ──
  async function onConfirmCandidate(c: TraceCandidate) {
    setBusy(true);
    try {
      const link = await createTraceLink({
        from_record_id: c.from.id,
        to_record_id: c.to.id,
        rule_id: c.rule_id,
        matched_fields: c.match_fields,
        match_score: c.match_score,
        note: "由候选确认建立",
        auto_confirm: true,
      });
      toast.success("关联已建立", `关联 ID ${link.id}`);
      void loadCandidates();
      void loadLinks();
      void loadLogs();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "关联失败";
      toast.error("关联失败", msg);
    } finally {
      setBusy(false);
    }
  }

  async function onRejectCandidate() {
    if (!rejecting) return;
    setBusy(true);
    try {
      await createTraceLink({
        from_record_id: rejecting.from.id,
        to_record_id: rejecting.to.id,
        rule_id: rejecting.rule_id,
        matched_fields: rejecting.match_fields,
        match_score: rejecting.match_score,
        note: rejectNote || "候选被驳回",
        auto_confirm: false,
      });
      // 找到刚建的 pending 关联并驳回
      const res = await fetchLinks({ status: "pending", page: 1, page_size: 50 });
      const target = res.items.find(
        (l) =>
          l.from?.id === rejecting.from.id && l.to?.id === rejecting.to.id,
      );
      if (target) await rejectTraceLink(target.id, rejectNote);
      toast.success("已驳回该候选");
      setRejecting(null);
      setRejectNote("");
      void loadCandidates();
      void loadLogs();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "驳回失败";
      toast.error("驳回失败", msg);
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmLink(link: TraceLink) {
    setBusy(true);
    try {
      await confirmTraceLink(link.id);
      toast.success("已确认关联");
      void loadLinks();
      void loadLogs();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "确认失败";
      toast.error("确认失败", msg);
    } finally {
      setBusy(false);
    }
  }

  async function onUnlink() {
    if (!unlinking) return;
    setBusy(true);
    try {
      await unlinkTrace(unlinking.id, unlinkNote);
      toast.success("已解除关联", "操作已写入溯源日志");
      setUnlinking(null);
      setUnlinkNote("");
      void loadLinks();
      void loadLogs();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "解除失败";
      toast.error("解除失败", msg);
    } finally {
      setBusy(false);
    }
  }

  /** 路径节点按环节顺序排列，并标出缺失环节 */
  const chainView = useMemo(() => {
    if (!path) return [];
    const byStage = new Map<string, TraceRecordView>();
    for (const node of path.chain) byStage.set(node.stage, node);
    return stageOrder.map((stage) => ({
      stage,
      meta: stageMap[stage],
      node: byStage.get(stage) ?? null,
    }));
  }, [path, stageOrder, stageMap]);

  return (
    <div className="space-y-4">
      {/* ── 标签页 ── */}
      <Tabs
        active={tab}
        onChange={(k) => setTab(k as TabKey)}
        tabs={[
          { key: "path", label: "逆向追踪" },
          {
            key: "candidates",
            label: "候选关联",
            count: candidates?.total,
          },
          { key: "links", label: "关联管理", count: links?.total },
          { key: "logs", label: "操作日志", count: logs?.total },
        ]}
        className="w-fit"
      />

      {/* ══════════ 逆向追踪 ══════════ */}
      {tab === "path" && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>
                <GitBranch className="h-4 w-4 text-brand" />
                从市场端逆向追溯
              </CardTitle>
              <span className="text-[12px] text-muted-foreground">
                选择一条记录，沿已确认的关联一路回溯到苗种端
              </span>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={recordId}
                  onChange={(e) => {
                    setRecordId(e.target.value);
                    if (e.target.value) {
                      setParams({ record: e.target.value });
                      setTab("path");
                    }
                  }}
                  className="h-9 min-w-[280px] flex-1"
                >
                  <option value="">选择要追溯的检测记录…</option>
                  {(marketEntries?.items ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      [{r.stage_label}] {r.sample_name} · {r.subject_name} ·{" "}
                      {r.sample_date}
                      {r.has_upstream ? " · 有上游" : " · 无上游"}
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  value={recordId}
                  onChange={(e) => {
                    setRecordId(e.target.value);
                    setParams(e.target.value ? { record: e.target.value } : {});
                  }}
                  placeholder="检测记录 ID"
                  className="h-9 w-[130px]"
                />
                <Button
                  variant="outline"
                  onClick={() => void loadPath(recordId)}
                  disabled={pathLoading || !recordId}
                >
                  {pathLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  追溯
                </Button>
              </div>

              <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                逆向追踪只走<strong className="text-foreground">已确认</strong>
                的关联 —— 未确认的候选不会出现在路径里，避免把不确定的链路画成结论。
              </p>
            </CardContent>
          </Card>

          {path && (
            <>
              {/* 链路摘要 */}
              <Card
                className={
                  path.summary.residue_spread
                    ? "border-status-danger/40 bg-status-danger/[0.05]"
                    : ""
                }
              >
                <CardHeader>
                  <CardTitle>溯源结论</CardTitle>
                  <span className="text-[12px] text-muted-foreground">
                    链路 {path.summary.link_count} 段 · 覆盖{" "}
                    {path.summary.stage_count} / 5 个环节
                  </span>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={path.summary.complete ? "done" : "warn"}>
                      {path.summary.complete ? "链路完整" : "链路不完整"}
                    </Badge>
                    <RiskBadge level={path.summary.worst_risk} />
                    {path.summary.residue_spread && (
                      <Badge tone="danger">
                        <TriangleAlert className="h-3 w-3" />
                        残留扩散
                      </Badge>
                    )}
                    {path.summary.failed_stages.length > 0 && (
                      <span className="text-[12px] text-muted-foreground">
                        不合格环节：
                        {path.summary.failed_stages.join("、")}
                      </span>
                    )}
                  </div>

                  {path.summary.missing_stages.length > 0 && (
                    <p className="text-[12px] text-muted-foreground">
                      缺失环节：
                      {path.summary.missing_stages
                        .map((s) => stageMap[s]?.label ?? s)
                        .join("、")}
                      —— 未关联不代表没有数据，只是这条链上没连上。
                    </p>
                  )}

                  {path.summary.residue_spread && (
                    <div className="rounded-xl border border-status-danger/40 bg-status-danger/[0.07] px-4 py-3">
                      <p className="text-[13px] font-medium text-status-danger">
                        检测到残留扩散
                      </p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                        链路上存在「上游合格、下游不合格」的相邻环节，
                        说明残留是在该环节之后引入的。建议重点核查该环节的用药与交叉污染情况。
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* 链路时间轴 */}
              <Card>
                <CardHeader>
                  <CardTitle>全链路路径</CardTitle>
                  <span className="text-[12px] text-muted-foreground">
                    苗种 → 养殖 → 加工 → 贮运 → 市场
                  </span>
                </CardHeader>
                <CardContent>
                  <div className="relative">
                    <span className="absolute left-[15px] top-2 bottom-2 w-px bg-gradient-to-b from-[#0e9fae] via-[#7c5cf0] to-[#059669]" />
                    <ol className="space-y-3">
                      {chainView.map(({ stage, meta, node }) => (
                        <li key={stage} className="relative pl-11">
                          <span
                            className="absolute left-0 top-3 flex h-[30px] w-[30px] items-center justify-center rounded-full border-2 text-[11px] font-semibold"
                            style={
                              node
                                ? {
                                    borderColor: meta?.color,
                                    background: `${meta?.color}22`,
                                    color: meta?.color,
                                  }
                                : {
                                    borderColor: "oklch(1 0 0 / 18%)",
                                    background: "var(--card)",
                                    color: "oklch(0.68 0 0)",
                                  }
                            }
                          >
                            {meta?.short?.slice(0, 1) ?? "?"}
                          </span>

                          <div
                            className={
                              node
                                ? "rounded-xl border bg-muted/60 p-3.5"
                                : "rounded-xl border border-dashed p-3.5 opacity-70"
                            }
                          >
                            {node ? (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className="text-[13px] font-medium"
                                      style={{ color: meta?.color }}
                                    >
                                      {meta?.label}
                                    </span>
                                    <JudgementBadge judgement={node.judgement} />
                                    <RiskBadge level={node.risk_level} />
                                  </div>
                                  <span className="font-mono text-[11.5px] text-muted-foreground">
                                    {node.record_no}
                                  </span>
                                </div>

                                <div className="mt-2 grid gap-x-6 gap-y-1 text-[12px] text-muted-foreground sm:grid-cols-2">
                                  <span>
                                    样品：{node.sample_name || "—"} ·{" "}
                                    {node.species || "—"}
                                  </span>
                                  <span>
                                    单位：{node.subject_name || "—"}
                                  </span>
                                  <span>抽样日期：{node.sample_date || "—"}</span>
                                  <span>批次号：{node.batch_no || "—"}</span>
                                </div>

                                {Array.isArray(node.exceed_items) &&
                                  node.exceed_items.length > 0 && (
                                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                                    {node.exceed_items.map((x, i) => (
                                      <span
                                        key={`${x.code}-${i}`}
                                        className="rounded-md border border-status-danger/35 bg-status-danger/10 px-1.5 py-0.5 text-[11px] text-status-danger"
                                      >
                                        {x.name} {x.value ?? "检出"}
                                        {x.unit} {x.ratio ? `（${x.ratio}倍）` : ""}
                                      </span>
                                    ))}
                                  </div>
                                )}

                                {node.matched_fields && node.matched_fields.length > 0 && (
                                  <p className="mt-2 text-[11px] text-muted-foreground">
                                    命中字段：
                                    {node.matched_fields.join("、")}
                                  </p>
                                )}
                              </>
                            ) : (
                              <p className="text-[12.5px] text-muted-foreground">
                                {meta?.label} —— 该环节未关联到本链路上的记录
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                </CardContent>
              </Card>
            </>
          )}

          {!path && !pathLoading && (
            <EmptyState
              icon={<GitBranch className="h-5 w-5" />}
              title="选择一条记录开始逆向追踪"
              description="通常从市场端的抽检记录开始 —— 系统会沿已确认的关联逐环节回溯，并标注每个环节的检测结果。"
            />
          )}
        </>
      )}

      {/* ══════════ 候选关联 ══════════ */}
      {tab === "candidates" && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>
                <Link2 className="h-4 w-4 text-brand" />
                规则匹配出的候选关联
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={candStage}
                  onChange={(e) => setCandStage(e.target.value)}
                  className="h-8 w-[140px]"
                >
                  <option value="">全部上游环节</option>
                  {stages.map((s) => (
                    <option key={s.key} value={s.key}>
                      从{s.label}
                    </option>
                  ))}
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadCandidates()}
                  disabled={candLoading}
                >
                  <RefreshCw
                    className={
                      candLoading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"
                    }
                  />
                  重新匹配
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-xl border bg-muted/25 p-3.5">
                <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                  系统按关联规则跑出候选，但<b className="text-foreground">
                    不会自动建立数据链
                  </b>
                  。确认之前，这些只是「可能同源」的记录对；不确定就不关联。
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {(candidates?.rules ?? []).map((r) => (
                    <span
                      key={r.id}
                      className="rounded-md border border-border bg-muted px-1.5 py-0.5 text-[11px]"
                    >
                      {r.from_stage_label} → {r.to_stage_label} · {r.name}
                    </span>
                  ))}
                </div>
              </div>

              {candidates && candidates.items.length === 0 ? (
                <EmptyState
                  title="没有匹配到候选"
                  description="可能是相邻环节的数据字段不一致 —— 可以在「系统设置 → 关联规则」里调整匹配字段，或先补录对应环节的数据。"
                />
              ) : (
                <div className="space-y-2.5">
                  {(candidates?.items ?? []).map((c, i) => (
                    <CandidateRow
                      key={`${c.from.id}-${c.to.id}-${i}`}
                      candidate={c}
                      busy={busy}
                      canConfirm={admin}
                      onConfirm={() => onConfirmCandidate(c)}
                      onReject={() => setRejecting(c)}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* ══════════ 关联管理 ══════════ */}
      {tab === "links" && (
        <Card>
          <CardHeader>
            <CardTitle>已建立的关联</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={linkStatus}
                onChange={(e) => {
                  setLinkStatus(e.target.value);
                  setLinkPage(1);
                }}
                className="h-8 w-[120px]"
              >
                <option value="">全部状态</option>
                <option value="confirmed">已确认</option>
                <option value="pending">待确认</option>
                <option value="rejected">已驳回</option>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadLinks()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                刷新
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {links && links.items.length === 0 ? (
              <EmptyState
                title="暂无关联"
                description="到「候选关联」标签页确认候选，即可建立数据链。"
              />
            ) : (
              <div className="space-y-2.5">
                {(links?.items ?? []).map((l) => (
                  <div
                    key={l.id}
                    className="rounded-xl border bg-muted/60 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {l.status === "confirmed" ? (
                          <Badge tone="done">已确认</Badge>
                        ) : l.status === "pending" ? (
                          <Badge tone="warn">待确认</Badge>
                        ) : (
                          <Badge>已驳回</Badge>
                        )}
                        {l.rule_name && (
                          <span className="text-[11.5px] text-muted-foreground">
                            规则：{l.rule_name}
                          </span>
                        )}
                        <span className="text-[11.5px] text-muted-foreground">
                          匹配度 {Math.round((l.match_score ?? 0) * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {l.status === "pending" && admin && (
                          <Button size="xs" onClick={() => onConfirmLink(l)}>
                            <Check className="h-3.5 w-3.5" />
                            确认
                          </Button>
                        )}
                        {l.status === "confirmed" && admin && (
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => setUnlinking(l)}
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            解除
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
                      <RecordChip node={l.from} />
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      <RecordChip node={l.to} />
                    </div>

                    {l.confirmed_by && (
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        {l.confirmed_by} 于 {shortTime(l.confirmed_at)} 确认
                        {l.note ? ` · ${l.note}` : ""}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {links && (
              <Pagination
                page={links.page}
                pageSize={links.page_size}
                total={links.total}
                onPage={setLinkPage}
              />
            )}
          </CardContent>
        </Card>
      )}

      {/* ══════════ 操作日志 ══════════ */}
      {tab === "logs" && (
        <Card>
          <CardHeader>
            <CardTitle>
              <History className="h-4 w-4 text-brand" />
              关联操作日志
            </CardTitle>
            <span className="text-[12px] text-muted-foreground">
              建立 / 确认 / 驳回 / 解除 全程留痕
            </span>
          </CardHeader>
          <CardContent className="space-y-3">
            {logs && logs.items.length === 0 ? (
              <EmptyState title="暂无操作日志" />
            ) : (
              <ul className="space-y-2">
                {(logs?.items ?? []).map((log) => (
                  <li
                    key={log.id}
                    className="flex items-start gap-3 rounded-xl border bg-muted/60 px-3.5 py-2.5"
                  >
                    <span
                      className={
                        log.action === "unlink"
                          ? "mt-0.5 shrink-0 rounded-md bg-status-warn/15 px-1.5 py-0.5 text-[10.5px] text-status-warn"
                          : log.action === "confirm"
                            ? "mt-0.5 shrink-0 rounded-md bg-status-done/15 px-1.5 py-0.5 text-[10.5px] text-status-done"
                            : "mt-0.5 shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10.5px] text-muted-foreground"
                      }
                    >
                      {log.action_label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] leading-relaxed">
                        {log.detail || "—"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {log.operator || "系统"} · {shortTime(log.created_at)}
                        {log.from_stage_label && log.to_stage_label
                          ? ` · ${log.from_stage_label} → ${log.to_stage_label}`
                          : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {logs && (
              <Pagination
                page={logs.page}
                pageSize={logs.page_size}
                total={logs.total}
                onPage={setLogPage}
              />
            )}
          </CardContent>
        </Card>
      )}

      {/* ── 驳回候选 ── */}
      <Dialog
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title="驳回该候选关联"
        description="驳回后这一对记录不会建立数据链，驳回理由会写入日志。"
        width="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejecting(null)}>
              取消
            </Button>
            <Button variant="destructive" onClick={onRejectCandidate} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              确认驳回
            </Button>
          </>
        }
      >
        <label className="block">
          <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
            驳回理由
          </span>
          <Textarea
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="如：批次号不同，实为两批产品"
          />
        </label>
      </Dialog>

      {/* ── 解除关联 ── */}
      <ConfirmDialog
        open={Boolean(unlinking)}
        onClose={() => setUnlinking(null)}
        onConfirm={onUnlink}
        busy={busy}
        tone="danger"
        title="解除关联"
        confirmText="确认解除"
        message={
          <div className="space-y-3">
            <p>
              解除后这一段链路将不再参与逆向追踪，操作会写入溯源日志。
            </p>
            <Textarea
              value={unlinkNote}
              onChange={(e) => setUnlinkNote(e.target.value)}
              placeholder="解除原因（可选）"
            />
          </div>
        }
      />
    </div>
  );
}

/** 候选行：上游记录 → 下游记录 */
function CandidateRow({
  candidate,
  busy,
  canConfirm,
  onConfirm,
  onReject,
}: {
  candidate: TraceCandidate;
  busy: boolean;
  canConfirm: boolean;
  onConfirm: () => void;
  onReject: () => void;
}) {
  const score = Math.round((candidate.match_score ?? 0) * 100);
  return (
    <div className="rounded-xl border bg-muted/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            tone={score >= 100 ? "done" : score >= 60 ? "warn" : "default"}
          >
            匹配度 {score}%
          </Badge>
          {candidate.rule_name && (
            <span className="text-[11.5px] text-muted-foreground">
              规则：{candidate.rule_name}
            </span>
          )}
          {candidate.existing_status && (
            <Badge tone="info">
              {candidate.existing_status === "confirmed"
                ? "已建立关联"
                : candidate.existing_status === "pending"
                  ? "已建待确认"
                  : "已驳回"}
            </Badge>
          )}
        </div>
        {canConfirm && !candidate.existing_link_id && (
          <div className="flex items-center gap-1.5">
            <Button size="xs" variant="outline" onClick={onReject}>
              <X className="h-3.5 w-3.5" />
              驳回
            </Button>
            <Button size="xs" onClick={onConfirm} disabled={busy}>
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              确认关联
            </Button>
          </div>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
        <RecordChip node={candidate.from} />
        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
        <RecordChip node={candidate.to} />
      </div>

      {candidate.match_fields.length > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          命中字段：
          {candidate.match_fields
            .map(
              (f) =>
                ({
                  sample_name: "样品名称",
                  sample_date: "抽样日期",
                  subject_name: "被抽样单位名称",
                  species: "品种",
                  batch_no: "批次号",
                  origin: "产地",
                  quantity: "数量",
                })[f] ?? f,
            )
            .join("、")}
        </p>
      )}
    </div>
  );
}

/** 记录小徽标 */
function RecordChip({ node }: { node: TraceRecordView | null }) {
  if (!node) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted px-2 py-1">
      <span className="text-[11px] text-muted-foreground">
        {node.stage_label}
      </span>
      <span className="text-[12px]">{node.sample_name || node.record_no}</span>
      <JudgementBadge judgement={node.judgement} />
    </span>
  );
}

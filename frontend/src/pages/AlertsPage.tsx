/**
 * 预警中心 —— 自动生成的风险工单列表与处置。
 *
 * 四类预警：
 *   forbidden   检出禁用药（严重）
 *   exceed      常规药物超出限量（预警 / 严重）
 *   near_limit  达到限量 80%~100%（关注）
 *   trace_spread 链上「上游合格、下游不合格」的残留扩散（由溯源侧触发）
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  BellRing,
  CheckCircle2,
  CircleSlash,
  Eye,
  Loader2,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Pagination, StatCard, Tabs } from "@/components/ui/stat-card";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { BarChart, DonutChart } from "@/components/charts/chart-kit";
import { fetchAlerts, handleAlert } from "@/api";
import { ApiError } from "@/api/http";
import { shortTime } from "@/lib/format";
import { useMeta } from "@/lib/meta";
import type { AlertItem, AlertList } from "@/types";

const PAGE_SIZE = 20;

const TYPE_LABEL: Record<string, string> = {
  forbidden: "禁用药检出",
  exceed: "超出限量",
  near_limit: "接近限量",
  trace_spread: "链上扩散",
};

export default function AlertsPage() {
  const toast = useToast();
  const { stages } = useMeta();

  const [data, setData] = useState<AlertList | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [level, setLevel] = useState("");
  const [stage, setStage] = useState("");
  const [alertType, setAlertType] = useState("");
  const [page, setPage] = useState(1);

  const [handling, setHandling] = useState<AlertItem | null>(null);
  const [handleStatus, setHandleStatus] = useState("handled");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAlerts({
        status,
        level,
        stage,
        alert_type: alertType,
        page,
        page_size: PAGE_SIZE,
      });
      setData(res);
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "预警加载失败";
      toast.error("加载失败", msg);
    } finally {
      setLoading(false);
    }
  }, [status, level, stage, alertType, page, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onHandle() {
    if (!handling) return;
    setBusy(true);
    try {
      await handleAlert(handling.id, { status: handleStatus, note });
      toast.success(
        handleStatus === "handled" ? "已处置" : "已忽略",
        handling.title,
      );
      setHandling(null);
      setNote("");
      void load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "处置失败";
      toast.error("处置失败", msg);
    } finally {
      setBusy(false);
    }
  }

  const stats = data?.stats;
  const items = data?.items ?? [];

  /** 按类型统计（用于图表） */
  const typeCounts = items.reduce<Record<string, number>>((acc, a) => {
    acc[a.alert_type] = (acc[a.alert_type] ?? 0) + 1;
    return acc;
  }, {});

  const levelDonut = [
    { name: "严重", value: stats?.severe ?? 0, color: "#dc2626" },
    { name: "预警", value: stats?.warn ?? 0, color: "#d97706" },
    { name: "关注", value: stats?.watch ?? 0, color: "#0284c7" },
  ];

  return (
    <div className="space-y-4">
      {/* ── KPI ── */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="待处理预警"
          value={stats?.open ?? 0}
          unit="条"
          tone={(stats?.open ?? 0) > 0 ? "danger" : "done"}
          icon={<BellRing className="h-4 w-4" />}
          hint="需要管理员处置的工单"
        />
        <StatCard
          label="严重 · 禁用药 / 超标 2 倍以上"
          value={stats?.severe ?? 0}
          unit="条"
          tone="danger"
          icon={<TriangleAlert className="h-4 w-4" />}
        />
        <StatCard
          label="预警 · 超出限量"
          value={stats?.warn ?? 0}
          unit="条"
          tone="warn"
          icon={<Eye className="h-4 w-4" />}
        />
        <StatCard
          label="已处置"
          value={stats?.handled ?? 0}
          unit="条"
          tone="done"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

      {/* ── 图表 ── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>待处理预警等级分布</CardTitle>
          </CardHeader>
          <CardContent>
            <DonutChart
              items={levelDonut}
              centerValue={String(stats?.open ?? 0)}
              centerLabel="待处理"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>本页预警类型分布</CardTitle>
            <span className="text-[12px] text-muted-foreground">
              共 {items.length} 条
            </span>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <p className="py-10 text-center text-[12.5px] text-muted-foreground">
                暂无预警
              </p>
            ) : (
              <BarChart
                horizontal
                labels={Object.keys(typeCounts).map(
                  (k) => TYPE_LABEL[k] ?? k,
                )}
                values={Object.values(typeCounts)}
                colors={Object.keys(typeCounts).map((k) =>
                  k === "forbidden"
                    ? "#dc2626"
                    : k === "exceed"
                      ? "#d97706"
                      : k === "near_limit"
                        ? "#0284c7"
                        : "#7c5cf0",
                )}
                valueSuffix=" 条"
                height={Math.max(120, Object.keys(typeCounts).length * 28)}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── 筛选 + 列表 ── */}
      <Card>
        <CardHeader>
          <CardTitle>预警工单</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              active={status}
              onChange={(k) => {
                setStatus(k);
                setPage(1);
              }}
              tabs={[
                { key: "", label: "全部" },
                { key: "open", label: "待处理", count: stats?.open },
                { key: "handled", label: "已处置", count: stats?.handled },
                { key: "ignored", label: "已忽略" },
              ]}
            />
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
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={level}
              onChange={(e) => {
                setLevel(e.target.value);
                setPage(1);
              }}
              className="h-8 w-[120px]"
            >
              <option value="">全部等级</option>
              <option value="severe">严重</option>
              <option value="warn">预警</option>
              <option value="watch">关注</option>
            </Select>
            <Select
              value={stage}
              onChange={(e) => {
                setStage(e.target.value);
                setPage(1);
              }}
              className="h-8 w-[130px]"
            >
              <option value="">全部环节</option>
              {stages.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </Select>
            <Select
              value={alertType}
              onChange={(e) => {
                setAlertType(e.target.value);
                setPage(1);
              }}
              className="h-8 w-[130px]"
            >
              <option value="">全部类型</option>
              {Object.entries(TYPE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>

          {items.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="没有符合条件的预警"
              description="检测数据入库后，系统会自动扫描禁用药、超标与临限情况并生成工单。"
            />
          ) : (
            <div className="space-y-2.5">
              {items.map((a) => (
                <AlertRow
                  key={a.id}
                  alert={a}
                  onHandle={() => {
                    setHandling(a);
                    setHandleStatus("handled");
                    setNote("");
                  }}
                />
              ))}
            </div>
          )}

          {data && (
            <Pagination
              page={data.page}
              pageSize={data.page_size}
              total={data.total}
              onPage={setPage}
            />
          )}
        </CardContent>
      </Card>

      {/* ── 处置弹窗 ── */}
      <Dialog
        open={Boolean(handling)}
        onClose={() => setHandling(null)}
        title="处置预警工单"
        description={handling?.title}
        width="max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setHandling(null)}>
              取消
            </Button>
            <Button onClick={onHandle} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              确认提交
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {handling && (
            <div className="rounded-xl border bg-muted/30 p-3">
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                {handling.detail}
              </p>
            </div>
          )}
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              处置结果
            </span>
            <Select
              value={handleStatus}
              onChange={(e) => setHandleStatus(e.target.value)}
            >
              <option value="handled">已处置 —— 已核实并采取措施</option>
              <option value="ignored">忽略 —— 经核实不构成风险</option>
              <option value="open">退回待处理</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              处置说明
            </span>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="记录核实过程、采取措施与责任人"
            />
          </label>
        </div>
      </Dialog>
    </div>
  );
}

function AlertRow({
  alert,
  onHandle,
}: {
  alert: AlertItem;
  onHandle: () => void;
}) {
  const levelTone =
    alert.level === "severe"
      ? "danger"
      : alert.level === "warn"
        ? "warn"
        : "info";

  const statusBadge =
    alert.status === "open" ? (
      <Badge tone="danger">待处理</Badge>
    ) : alert.status === "handled" ? (
      <Badge tone="done">已处置</Badge>
    ) : (
      <Badge>已忽略</Badge>
    );

  return (
    <div
      className={
        alert.status === "open" && alert.level === "severe"
          ? "rounded-xl border border-status-danger/35 bg-status-danger/[0.05] p-3.5"
          : "rounded-xl border bg-muted/60 p-3.5"
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={levelTone}>{alert.level_label}</Badge>
            <Badge>{TYPE_LABEL[alert.alert_type] ?? alert.alert_type}</Badge>
            {statusBadge}
            {alert.stage_label && (
              <span className="text-[11.5px] text-muted-foreground">
                {alert.stage_label}环节
              </span>
            )}
          </div>
          <p className="mt-2 text-[13.5px] font-medium">{alert.title}</p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            {alert.detail}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted-foreground">
            <span>
              检测编号：
              <span className="font-mono text-foreground">
                {alert.record_no}
              </span>
            </span>
            {alert.subject_name && <span>单位：{alert.subject_name}</span>}
            <span>{shortTime(alert.created_at)}</span>
            {alert.handler && (
              <span>
                处置人：{alert.handler}
                {alert.handle_note ? ` · ${alert.handle_note}` : ""}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to={`/app/trace?record=${alert.record_id}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <CircleSlash className="h-3.5 w-3.5" />
            溯源
          </Link>
          {alert.status === "open" && (
            <Button size="sm" onClick={onHandle}>
              处置
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

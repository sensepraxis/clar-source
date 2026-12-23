/**
 * 系统设置 —— 三个区块：
 *   1. 账号管理（管理员）：新增 / 停用 / 改角色 / 重置密码
 *   2. 关联规则（管理员）：配置「哪些字段参与上下游匹配」
 *   3. 修改密码（所有人）：改自己的登录密码
 */
import { useCallback, useEffect, useState } from "react";
import {
  KeyRound,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { EmptyState, Tabs } from "@/components/ui/stat-card";
import { useToast } from "@/components/ui/toast";
import { changePassword } from "@/api/auth";
import {
  createLinkRule,
  createUser,
  deleteLinkRule,
  deleteUser,
  fetchLinkRules,
  fetchUsers,
  setUserPassword,
  updateLinkRule,
  updateUser,
} from "@/api";
import { ApiError } from "@/api/http";
import { shortTime } from "@/lib/format";
import { useMeta } from "@/lib/meta";
import { getUsername, isAdmin } from "@/lib/auth";
import type { LinkRule, UserInfo } from "@/types";

type TabKey = "users" | "rules" | "password";

interface UserForm {
  username: string;
  password: string;
  display_name: string;
  role: "admin" | "operator";
  enabled: boolean;
}

interface RuleForm {
  name: string;
  from_stage: string;
  to_stage: string;
  match_fields: string[];
  match_mode: "all" | "any";
  priority: number;
  description: string;
  enabled: boolean;
}

export default function SettingsPage() {
  const admin = isAdmin();
  const [tab, setTab] = useState<TabKey>(admin ? "users" : "password");

  const tabs = [
    ...(admin
      ? ([
          { key: "users", label: "账号管理" },
          { key: "rules", label: "关联规则" },
        ] as { key: string; label: string }[])
      : []),
    { key: "password", label: "修改密码" },
  ];

  return (
    <div className="space-y-4">
      <Tabs active={tab} onChange={(k) => setTab(k as TabKey)} tabs={tabs} className="w-fit" />

      {tab === "users" && admin && <UserPanel />}
      {tab === "rules" && admin && <RulePanel />}
      {tab === "password" && <PasswordPanel />}
    </div>
  );
}

/* ══════════════════════════ 账号管理 ══════════════════════════ */

function UserPanel() {
  const toast = useToast();
  const [users, setUsers] = useState<UserInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserInfo | null>(null);
  const [form, setForm] = useState<UserForm>({
    username: "",
    password: "",
    display_name: "",
    role: "operator",
    enabled: true,
  });
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<UserInfo | null>(null);
  const [resetting, setResetting] = useState<UserInfo | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchUsers();
      setUsers(list);
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "账号加载失败";
      toast.error("加载失败", msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({
      username: "",
      password: "",
      display_name: "",
      role: "operator",
      enabled: true,
    });
    setFormOpen(true);
  }

  function openEdit(u: UserInfo) {
    setEditing(u);
    setForm({
      username: u.username,
      password: "",
      display_name: u.display_name ?? "",
      role: u.role,
      enabled: u.enabled ?? true,
    });
    setFormOpen(true);
  }

  async function onSave() {
    if (busy) return;
    if (!editing) {
      if (!form.username.trim() || !form.password) {
        toast.error("请填写账号与初始密码");
        return;
      }
    }
    setBusy(true);
    try {
      if (editing) {
        await updateUser(editing.username, {
          display_name: form.display_name,
          role: form.role,
          enabled: form.enabled,
        });
        toast.success("已保存");
      } else {
        await createUser({
          username: form.username.trim(),
          password: form.password,
          display_name: form.display_name.trim() || form.username.trim(),
          role: form.role,
          enabled: form.enabled,
        });
        toast.success("已新增账号");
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
      await deleteUser(deleting.username);
      toast.success("已删除账号");
      setDeleting(null);
      void load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "删除失败";
      toast.error("删除失败", msg);
    } finally {
      setBusy(false);
    }
  }

  async function onResetPassword() {
    if (!resetting) return;
    if (!newPassword) {
      toast.error("请输入新密码");
      return;
    }
    setBusy(true);
    try {
      await setUserPassword(resetting.username, newPassword);
      toast.success("密码已重置");
      setResetting(null);
      setNewPassword("");
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "重置失败";
      toast.error("重置失败", msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Users className="h-4 w-4 text-brand" />
          账号管理
        </CardTitle>
        <div className="flex items-center gap-2">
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
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            新增账号
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            加载中…
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {users.map((u) => (
              <div
                key={u.username}
                className="rounded-xl border bg-muted/60 p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-medium">
                      {u.display_name || u.username}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11.5px] text-muted-foreground">
                      {u.username}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      title="编辑"
                      onClick={() => openEdit(u)}
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="重置密码"
                      onClick={() => {
                        setResetting(u);
                        setNewPassword("");
                      }}
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                    </button>
                    {u.username !== getUsername() && (
                      <button
                        type="button"
                        title="删除"
                        onClick={() => setDeleting(u)}
                        className="rounded p-1 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-status-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Badge tone={u.role === "admin" ? "warn" : "info"}>
                    {u.role === "admin" ? "管理员" : "操作员"}
                  </Badge>
                  {u.enabled === false ? (
                    <Badge>已停用</Badge>
                  ) : (
                    <Badge tone="done">启用</Badge>
                  )}
                  {u.builtin && <Badge>内置</Badge>}
                </div>

                <p className="mt-2 text-[11px] text-muted-foreground">
                  最近登录：{shortTime(u.last_login_at ?? "")}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      {/* 账号编辑 */}
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `编辑账号 · ${editing.username}` : "新增账号"}
        width="max-w-md"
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
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              账号
            </span>
            <Input
              value={form.username}
              disabled={Boolean(editing)}
              onChange={(e) =>
                setForm((p) => ({ ...p, username: e.target.value }))
              }
              placeholder="登录用的账号"
            />
          </label>
          {!editing && (
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
                初始密码
              </span>
              <Input
                type="password"
                value={form.password}
                onChange={(e) =>
                  setForm((p) => ({ ...p, password: e.target.value }))
                }
                placeholder="至少 6 位"
              />
            </label>
          )}
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              显示名称
            </span>
            <Input
              value={form.display_name}
              onChange={(e) =>
                setForm((p) => ({ ...p, display_name: e.target.value }))
              }
              placeholder="如：张三（监测员）"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              角色
            </span>
            <Select
              value={form.role}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  role: e.target.value as "admin" | "operator",
                }))
              }
            >
              <option value="operator">操作员 —— 录入与查看</option>
              <option value="admin">管理员 —— 含字典、规则与关联确认</option>
            </Select>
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
            启用该账号
          </label>
        </div>
      </Dialog>

      {/* 重置密码 */}
      <Dialog
        open={Boolean(resetting)}
        onClose={() => setResetting(null)}
        title={`重置密码 · ${resetting?.username ?? ""}`}
        width="max-w-sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetting(null)}>
              取消
            </Button>
            <Button onClick={onResetPassword} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              确认重置
            </Button>
          </>
        }
      >
        <label className="block">
          <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
            新密码
          </span>
          <Input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="至少 6 位"
          />
        </label>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        busy={busy}
        tone="danger"
        title="删除账号"
        confirmText="确认删除"
        message={
          <>
            确定删除账号{" "}
            <span className="font-medium text-foreground">
              {deleting?.username}
            </span>{" "}
            吗？该账号将无法再登录系统。
          </>
        }
      />
    </Card>
  );
}

/* ══════════════════════════ 关联规则 ══════════════════════════ */

function RulePanel() {
  const toast = useToast();
  const { stages, meta } = useMeta();
  const [rules, setRules] = useState<LinkRule[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<LinkRule | null>(null);
  const [form, setForm] = useState<RuleForm>({
    name: "",
    from_stage: stages[0]?.key ?? "seedling",
    to_stage: stages[1]?.key ?? "aquaculture",
    match_fields: ["sample_name", "sample_date", "subject_name"],
    match_mode: "all",
    priority: 10,
    description: "",
    enabled: true,
  });
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<LinkRule | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchLinkRules();
      setRules(list);
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "规则加载失败";
      toast.error("加载失败", msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({
      name: "",
      from_stage: stages[0]?.key ?? "seedling",
      to_stage: stages[1]?.key ?? "aquaculture",
      match_fields: ["sample_name", "sample_date", "subject_name"],
      match_mode: "all",
      priority: 10,
      description: "",
      enabled: true,
    });
    setFormOpen(true);
  }

  function openEdit(r: LinkRule) {
    setEditing(r);
    setForm({
      name: r.name,
      from_stage: r.from_stage,
      to_stage: r.to_stage,
      match_fields: r.match_fields ?? [],
      match_mode: r.match_mode,
      priority: r.priority,
      description: r.description,
      enabled: Boolean(r.enabled),
    });
    setFormOpen(true);
  }

  async function onSave() {
    if (busy) return;
    if (!form.name.trim()) {
      toast.error("请填写规则名称");
      return;
    }
    if (form.match_fields.length === 0) {
      toast.error("请至少选择一个匹配字段");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        from_stage: form.from_stage,
        to_stage: form.to_stage,
        match_fields: form.match_fields,
        match_mode: form.match_mode,
        priority: Number(form.priority) || 0,
        description: form.description.trim(),
        enabled: form.enabled,
      };
      if (editing) {
        await updateLinkRule(editing.id, payload);
        toast.success("已保存规则");
      } else {
        await createLinkRule(payload);
        toast.success("已新增规则", "到「溯源追踪 → 候选关联」重新匹配即可看到候选");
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
      await deleteLinkRule(deleting.id);
      toast.success("已删除规则");
      setDeleting(null);
      void load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "删除失败";
      toast.error("删除失败", msg);
    } finally {
      setBusy(false);
    }
  }

  const fieldLabel = (key: string) =>
    (meta.link_match_fields ?? []).find((f) => f.key === key)?.label ?? key;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Link2 className="h-4 w-4 text-brand" />
          溯源关联规则
        </CardTitle>
        <div className="flex items-center gap-2">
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
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            新增规则
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="rounded-xl border bg-muted/25 p-3.5 text-[12.5px] leading-relaxed text-muted-foreground">
          规则决定「系统拿哪些字段去判断上下游记录是不是同一批产品」。
          规则只产出<b className="text-foreground">候选</b>，
          是否真正建立数据链由管理员在「溯源追踪 → 候选关联」里确认。
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            加载中…
          </div>
        ) : rules.length === 0 ? (
          <EmptyState title="暂无关联规则" />
        ) : (
          <div className="space-y-2.5">
            {rules.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border bg-muted/60 p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13.5px] font-medium">{r.name}</span>
                    <Badge tone="info">
                      {r.from_stage_label} → {r.to_stage_label}
                    </Badge>
                    <Badge tone={r.match_mode === "all" ? "done" : "warn"}>
                      {r.match_mode === "all" ? "全部字段相等" : "任一字段相等"}
                    </Badge>
                    {!r.enabled && <Badge>已停用</Badge>}
                    <span className="text-[11px] text-muted-foreground">
                      优先级 {r.priority}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(r.match_fields ?? []).map((f) => (
                      <span
                        key={f}
                        className="rounded-md border border-border bg-muted px-1.5 py-0.5 text-[11px]"
                      >
                        {fieldLabel(f)}
                      </span>
                    ))}
                  </div>
                  {r.description && (
                    <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                      {r.description}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title="编辑"
                    onClick={() => openEdit(r)}
                    className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="删除"
                    onClick={() => setDeleting(r)}
                    className="rounded p-1 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-status-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `编辑规则 · ${editing.name}` : "新增关联规则"}
        description="匹配字段越精确，候选越少但越准；可先建宽松规则再补精确规则。"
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
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              规则名称
            </span>
            <Input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="如：同名同日同单位匹配"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
                上游环节
              </span>
              <Select
                value={form.from_stage}
                onChange={(e) =>
                  setForm((p) => ({ ...p, from_stage: e.target.value }))
                }
              >
                {stages.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
                下游环节
              </span>
              <Select
                value={form.to_stage}
                onChange={(e) =>
                  setForm((p) => ({ ...p, to_stage: e.target.value }))
                }
              >
                {stages.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </label>
          </div>

          <div>
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              参与匹配的字段
            </span>
            <div className="flex flex-wrap gap-2">
              {(meta.link_match_fields ?? []).map((f) => {
                const checked = form.match_fields.includes(f.key);
                return (
                  <label
                    key={f.key}
                    className={
                      checked
                        ? "flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand/45 bg-brand/10 px-2.5 py-1.5 text-[12.5px] text-brand"
                        : "flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-accent"
                    }
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          match_fields: e.target.checked
                            ? [...p.match_fields, f.key]
                            : p.match_fields.filter((x) => x !== f.key),
                        }))
                      }
                      className="h-3.5 w-3.5 accent-[var(--brand)]"
                    />
                    {f.label}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
                匹配方式
              </span>
              <Select
                value={form.match_mode}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    match_mode: e.target.value as "all" | "any",
                  }))
                }
              >
                <option value="all">全部字段都相等才算命中</option>
                <option value="any">任一字段相等即命中</option>
              </Select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
                优先级
              </span>
              <Input
                type="number"
                value={form.priority}
                onChange={(e) =>
                  setForm((p) => ({ ...p, priority: Number(e.target.value) }))
                }
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              规则说明
            </span>
            <Textarea
              value={form.description}
              onChange={(e) =>
                setForm((p) => ({ ...p, description: e.target.value }))
              }
              placeholder="说明这条规则解决什么场景的问题"
            />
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
            启用该规则
          </label>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={onDelete}
        busy={busy}
        tone="danger"
        title="删除关联规则"
        confirmText="确认删除"
        message={
          <>
            确定删除规则{" "}
            <span className="font-medium text-foreground">{deleting?.name}</span>{" "}
            吗？已建立的关联不受影响，但这条规则将不再产出新候选。
          </>
        }
      />
    </Card>
  );
}

/* ══════════════════════════ 修改密码 ══════════════════════════ */

function PasswordPanel() {
  const toast = useToast();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    if (busy) return;
    if (!oldPassword || !newPassword) {
      toast.error("请填写完整");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("新密码至少 6 位");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("两次输入的新密码不一致");
      return;
    }
    setBusy(true);
    try {
      await changePassword(oldPassword, newPassword);
      toast.success("密码已修改", "下次登录请使用新密码");
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : "修改失败";
      toast.error("修改失败", msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>
          <ShieldCheck className="h-4 w-4 text-brand" />
          修改密码
        </CardTitle>
        <span className="text-[12px] text-muted-foreground">
          当前账号：{getUsername()}
        </span>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              当前密码
            </span>
            <Input
              type="password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              新密码
            </span>
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="至少 6 位"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11.5px] text-muted-foreground">
              确认新密码
            </span>
            <Input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
            />
          </label>
          <Button onClick={onSubmit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            <UserCog className="h-4 w-4" />
            确认修改
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * 登录页 —— 路由 `/login`。
 *
 * 视觉延续产品首页的浅色体系（左侧品牌面板 + 右侧登录表单），
 * 与 zhiorder 的登录页结构保持一致，但换成澄源自己的内容。
 */
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  User,
  Waves,
} from "lucide-react";

import { BrandMark } from "@/components/BrandMark";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { login } from "@/api/auth";
import { ApiError } from "@/api/http";
import { SESSION_TIMEOUT_MINUTES, setSession } from "@/lib/auth";

const HIGHLIGHTS = [
  {
    title: "全链条维度管理",
    desc: "苗种 / 养殖 / 加工 / 贮运 / 市场 五个环节独立列表、独立模板、独立统计口径。",
  },
  {
    title: "字典驱动药残宽表",
    desc: "孔雀石绿、氯霉素、地西泮、硝基呋喃类、恩诺沙星……参数随时扩展，模板同步生效。",
  },
  {
    title: "智能预警与逆向溯源",
    desc: "超标自动告警；从市场端一路回溯苗种端，每个环节的检测结果都标得清清楚楚。",
  },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const toast = useToast();

  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reason = params.get("reason");
  const from = params.get("from") || "/app";

  useEffect(() => {
    if (reason === "timeout") {
      setError("登录已因长时间未操作而失效，请重新登录。");
    }
  }, [reason]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!username.trim() || !password) {
      setError("请输入账号与密码");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await login(username.trim(), password);
      setSession(res.token, res.username, res.role, res.display_name);
      toast.success("登录成功", `欢迎回来，${res.display_name || res.username}`);
      navigate(from.startsWith("/app") ? from : "/app", { replace: true });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "登录失败，请稍后重试";
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lp-scope min-h-screen bg-[var(--lp-bg)] text-[var(--lp-fg)]">
      <div className="grid min-h-screen lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        {/* ── 左侧品牌面板 ── */}
        <aside className="lp-brand-panel relative hidden flex-col justify-between overflow-hidden px-12 py-14 lg:flex">
          <div className="lp-dot-grid" aria-hidden />
          <span className="lp-ripple" aria-hidden />
          <span
            className="lp-ripple"
            aria-hidden
            style={{ width: 320, height: 320, top: "18%", left: "-8%" }}
          />

          <div className="relative">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-[13px] text-[var(--lp-fg-dim)] transition-colors hover:text-[var(--lp-fg)]"
            >
              <ArrowLeft className="h-4 w-4" />
              返回产品首页
            </Link>

            <div className="mt-14 flex items-center gap-3">
              <BrandMark className="h-10 w-10" />
              <div>
                <p className="lp-wordmark">澄源</p>
                <p className="mt-1 text-[12px] tracking-[0.2em] text-[var(--lp-fg-dim)]">
                  CHENGYUAN
                </p>
              </div>
            </div>

            <h1 className="mt-12 max-w-lg text-[32px] font-bold leading-[1.25]">
              水产养殖药残监测数据的
              <br />
              <span className="lp-gradient-text">
                智能化收集、预警、分析服务
              </span>
            </h1>

            <ul className="mt-10 space-y-5">
              {HIGHLIGHTS.map((h) => (
                <li key={h.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklch,var(--lp-c1)_14%,transparent)] text-[var(--lp-c1)]">
                    <Waves className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-[14.5px] font-medium">{h.title}</p>
                    <p className="mt-1 max-w-md text-[13px] leading-relaxed text-[var(--lp-fg-dim)]">
                      {h.desc}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <p className="relative text-[12px] text-[var(--lp-fg-dim)]">
            © {new Date().getFullYear()} 澄源 · 让每一滴水的残留都看得见
          </p>
        </aside>

        {/* ── 右侧登录表单 ── */}
        <main className="flex items-center justify-center px-6 py-12">
          <div className="w-full max-w-[22rem]">
            <div className="lg:hidden">
              <Link
                to="/"
                className="inline-flex items-center gap-2 text-[13px] text-[var(--lp-fg-dim)]"
              >
                <ArrowLeft className="h-4 w-4" />
                返回产品首页
              </Link>
              <div className="mt-8 flex items-center gap-3">
                <BrandMark className="h-9 w-9" />
                <p className="lp-wordmark text-[24px]">澄源</p>
              </div>
            </div>

            <h2 className="mt-8 text-[22px] font-semibold lg:mt-0">登录工作台</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--lp-fg-dim)]">
              请使用分配的账号登录，会话在闲置 {SESSION_TIMEOUT_MINUTES} 分钟后自动失效。
            </p>

            <form onSubmit={onSubmit} className="mt-7 space-y-4">
              <div>
                <label
                  htmlFor="username"
                  className="mb-1.5 block text-[12.5px] text-[var(--lp-fg-dim)]"
                >
                  账号
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-fg-dim)]" />
                  <Input
                    id="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="请输入账号"
                    autoComplete="username"
                    autoFocus
                    className="h-10 pl-9"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-[12.5px] text-[var(--lp-fg-dim)]"
                >
                  密码
                </label>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-fg-dim)]" />
                  <Input
                    id="password"
                    type={showPwd ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="请输入密码"
                    autoComplete="current-password"
                    className="h-10 pl-9 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={showPwd ? "隐藏密码" : "显示密码"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--lp-fg-dim)] transition-colors hover:text-[var(--lp-fg)]"
                  >
                    {showPwd ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <p className="rounded-lg border border-[color-mix(in_oklch,var(--lp-danger)_38%,transparent)] bg-[color-mix(in_oklch,var(--lp-danger)_10%,transparent)] px-3 py-2 text-[12.5px] text-[var(--lp-danger)]">
                  {error}
                </p>
              )}

              <Button
                type="submit"
                disabled={busy}
                className="h-10 w-full gap-2 rounded-lg bg-[var(--lp-c1)] text-white hover:bg-[var(--lp-c1)]/90"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    登录中…
                  </>
                ) : (
                  <>
                    登录
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>

            <div className="mt-8 rounded-xl border border-[var(--lp-line)] bg-[var(--lp-surface)] p-4">
              <div className="flex items-center gap-2 text-[12.5px] text-[var(--lp-fg-dim)]">
                <ShieldCheck className="h-4 w-4 text-[var(--lp-c1)]" />
                初始管理员账号
              </div>
              <p className="mt-2 font-mono text-[12.5px] text-[var(--lp-fg)]">
                admin / admin123
              </p>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--lp-fg-dim)]">
                首次登录后请在「设置 → 账号管理」中修改密码。
              </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

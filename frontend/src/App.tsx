/**
 * 应用入口 —— 路由与登录门禁。
 *
 * 路由结构：
 *   /            产品首页（公开，营销落地页）
 *   /login       登录页（公开；已登录则自动回工作台）
 *   /app         工作台（受保护；未登录跳 /login?from=...）
 *   *             404 → 回退到产品首页
 *
 * 门禁有两层：
 *   1. 前端路由守卫 —— 未登录不给进 /app（体验层）
 *   2. 后端中间件   —— 没有令牌，业务接口一律 401（安全层）
 */
import { useEffect, type ReactNode } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";

import LandingPage from "@/pages/LandingPage";
import LoginPage from "@/pages/LoginPage";
import WorkspaceApp from "@/pages/WorkspaceApp";
import { SessionTimeoutWatcher } from "@/components/SessionTimeoutWatcher";
import { ToastProvider } from "@/components/ui/toast";
import {
  clearSession,
  getSessionEndReason,
  isLoggingOut,
  isSessionEnding,
  isTokenExpired,
  UNAUTHORIZED_EVENT,
  useAuth,
} from "@/lib/auth";

/** 计算「登录后回跳」的来源路径。 */
function safeFrom(pathname: string, search: string): string | null {
  if (pathname === "/login") return null;
  const full = pathname + search;
  return full === "/app" ? "/app" : full;
}

/** 拼出跳登录页的查询串。 */
function loginQuery(pathname: string, search: string): string {
  const from = safeFrom(pathname, search);
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  const reason = getSessionEndReason();
  if (reason) params.set("reason", reason);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

/** 受保护路由：未登录跳登录页，并带上来源路径以便登录后回跳 */
function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  // 令牌本地判定已过期时同样不给进（避免进页面后立刻被 401 弹回）
  const expired = isTokenExpired();

  // 会话刚失效时**不跳转**：此时 UnauthorizedWatcher 正在处理跳转，
  // 由它统一拼地址（它才知道该带 reason=timeout）。
  if (!isAuthenticated && !isLoggingOut() && !isSessionEnding()) {
    return (
      <Navigate to={`/login${loginQuery(location.pathname, location.search)}`} replace />
    );
  }
  if (isAuthenticated && expired && !isLoggingOut() && !isSessionEnding()) {
    return (
      <Navigate to={`/login${loginQuery(location.pathname, location.search)}`} replace />
    );
  }
  return <>{children}</>;
}

/** 已登录时访问 /login，直接回工作台 */
function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated && !isTokenExpired()) return <Navigate to="/app" replace />;
  return <>{children}</>;
}

/**
 * 令牌失效监听 —— 后端返回 401 时由 api 拦截器派发事件，这里负责跳转登录页。
 */
function UnauthorizedWatcher() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handler = () => {
      if (isLoggingOut()) return;
      // 必须先清掉本地令牌：否则登录态仍是「已登录」，
      // /login 会被 RedirectIfAuthed 弹回 /app，/app 又被 RequireAuth 放行，
      // 形成 /login ⇄ /app 的无限重定向。
      clearSession();
      navigate(`/login${loginQuery(location.pathname, location.search)}`, {
        replace: true,
      });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handler);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handler);
  }, [navigate, location.pathname, location.search]);

  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <UnauthorizedWatcher />
        <SessionTimeoutWatcher />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route
            path="/login"
            element={
              <RedirectIfAuthed>
                <LoginPage />
              </RedirectIfAuthed>
            }
          />
          <Route
            path="/app/*"
            element={
              <RequireAuth>
                <WorkspaceApp />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
}

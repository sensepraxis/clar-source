/**
 * 前端登录态管理
 *
 * 职责边界：
 *   - 只负责「有没有登录」这一状态的读写与广播；
 *   - 令牌由后端签发与校验，前端不做任何签名/解密；
 *   - 令牌存 localStorage（跨刷新保持），登出时清除。
 */
import { useSyncExternalStore } from "react";

const TOKEN_KEY = "chengyuan-token";
const USER_KEY = "chengyuan-user";
const ROLE_KEY = "chengyuan-role";
const NAME_KEY = "chengyuan-display-name";

/** 会话空闲超时（毫秒）—— 与后端 AUTH_TOKEN_TTL 保持一致 */
export const SESSION_IDLE_TIMEOUT_MS = 15 * 60 * 1000;
/** 空闲多少毫秒后开始弹出「即将超时」警告 */
export const SESSION_WARN_BEFORE_MS = 60 * 1000;
/** 会话有效期（分钟）—— 仅用于界面文案展示 */
export const SESSION_TIMEOUT_MINUTES = SESSION_IDLE_TIMEOUT_MS / 60000;

export type UserRole = "admin" | "operator";

interface AuthState {
  token: string | null;
  username: string | null;
  role: UserRole | null;
  displayName: string | null;
}

/** 内存镜像 —— 让 useSyncExternalStore 能在同标签页内即时感知变化 */
let state: AuthState = {
  token: null,
  username: null,
  role: null,
  displayName: null,
};
const listeners = new Set<() => void>();

/**
 * 主动登出标记。
 *
 * 登出时先清令牌、再跳转到产品首页。清令牌会让 useSyncExternalStore
 * **同步**触发一次 re-render，此时路由守卫看到「未登录」就先一步把用户踢到了
 * /login?from=/app，覆盖掉我们本来要去的地方。这个标记在登出期间临时「放行」守卫。
 */
let loggingOut = false;

function readStorage(): AuthState {
  try {
    return {
      token: localStorage.getItem(TOKEN_KEY),
      username: localStorage.getItem(USER_KEY),
      role: (localStorage.getItem(ROLE_KEY) as UserRole | null) ?? null,
      displayName: localStorage.getItem(NAME_KEY),
    };
  } catch {
    return { token: null, username: null, role: null, displayName: null };
  }
}

function writeStorage(next: AuthState) {
  try {
    if (next.token) localStorage.setItem(TOKEN_KEY, next.token);
    else localStorage.removeItem(TOKEN_KEY);
    if (next.username) localStorage.setItem(USER_KEY, next.username);
    else localStorage.removeItem(USER_KEY);
    if (next.role) localStorage.setItem(ROLE_KEY, next.role);
    else localStorage.removeItem(ROLE_KEY);
    if (next.displayName) localStorage.setItem(NAME_KEY, next.displayName);
    else localStorage.removeItem(NAME_KEY);
  } catch {
    /* 忽略写入失败 */
  }
}

function emit() {
  state = readStorage();
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

// 首次加载从 localStorage 恢复
state = readStorage();

/** 同步读取令牌 */
export function getToken(): string | null {
  return state.token ?? readStorage().token;
}

/** 本地令牌是否已经过期（按令牌里的 exp 字段判断） */
export function isTokenExpired(): boolean {
  const token = getToken();
  if (!token) return true;
  try {
    const bodyB64 = token.split(".", 1)[0];
    const b64 = bodyB64.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    const exp = Number(payload?.exp ?? 0);
    if (!exp) return true;
    return exp - 2 <= Date.now() / 1000;
  } catch {
    return true;
  }
}

export function getUsername(): string | null {
  return state.username ?? readStorage().username;
}

export function getRole(): UserRole | null {
  return state.role ?? readStorage().role;
}

export function getDisplayName(): string | null {
  return state.displayName ?? readStorage().displayName;
}

/** 是否是管理员 */
export function isAdmin(): boolean {
  return getRole() === "admin";
}

/** 登录成功后写入 */
export function setSession(
  token: string,
  username: string,
  role: UserRole = "operator",
  displayName?: string,
) {
  resetSessionEndReason();
  writeStorage({
    token,
    username,
    role,
    displayName: displayName || username,
  });
  emit();
}

/** 用后端下发的续期令牌替换本地副本（滑动过期） */
export function refreshToken(token: string) {
  if (!token) return;
  const current = readStorage();
  writeStorage({ ...current, token });
  emit();
}

/** 登出 */
export function clearSession() {
  writeStorage({
    token: null,
    username: null,
    role: null,
    displayName: null,
  });
  emit();
}

/** 主动登出（带跳转）。 */
export function logout() {
  loggingOut = true;
  resetSessionEndReason();
  clearSession();
  setTimeout(() => {
    loggingOut = false;
  }, 0);
}

/** 当前是否处于「主动登出中」—— 路由守卫据此放行 */
export function isLoggingOut(): boolean {
  return loggingOut;
}

/**
 * 会话结束原因 —— 记录「这次为什么掉线」，供路由层跳转登录页时展示提示。
 *
 * 会话失效时有两处都想跳登录页（路由守卫 + 拦截器事件），
 * 各自拼查询串会互相覆盖。这里用「sticky」标记保证两处读到的值一致。
 */
let sessionEndReason: "timeout" | null = null;

export function markSessionEnded(reason: "timeout" = "timeout"): void {
  sessionEndReason = reason;
}

export function isSessionEnding(): boolean {
  return sessionEndReason !== null;
}

export function getSessionEndReason(): "timeout" | null {
  return sessionEndReason;
}

export function resetSessionEndReason(): void {
  sessionEndReason = null;
}

/** 令牌失效事件名（api 拦截器在 401 时派发，App 层负责跳转登录页） */
export const UNAUTHORIZED_EVENT = "chengyuan:unauthorized";

/** 订阅登录态变化 */
export function onAuthChange(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** React hook：订阅登录态 */
export function useAuth() {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => state);
  return {
    ...snapshot,
    isAuthenticated: Boolean(snapshot.token),
    isAdmin: snapshot.role === "admin",
    setSession,
    clearSession,
  };
}

/**
 * 会话空闲超时提醒 —— 15 分钟无操作自动退出登录。
 *
 * 提前 1 分钟弹倒计时警告；用户有任何操作（鼠标/键盘/滚动）即重置计时。
 */
import { useEffect, useRef, useState } from "react";
import { Clock3 } from "lucide-react";
import {
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_WARN_BEFORE_MS,
  clearSession,
  useAuth,
} from "@/lib/auth";

export function SessionTimeoutWatcher() {
  const { isAuthenticated } = useAuth();
  const [remaining, setRemaining] = useState<number | null>(null);
  const lastActive = useRef<number>(Date.now());

  useEffect(() => {
    if (!isAuthenticated) return;

    const markActive = () => {
      lastActive.current = Date.now();
    };
    const events = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "wheel",
      "touchstart",
    ] as const;
    events.forEach((e) => window.addEventListener(e, markActive, { passive: true }));

    const timer = window.setInterval(() => {
      const idle = Date.now() - lastActive.current;
      const left = SESSION_IDLE_TIMEOUT_MS - idle;
      if (left <= 0) {
        clearSession();
        setRemaining(null);
      } else if (left <= SESSION_WARN_BEFORE_MS) {
        setRemaining(Math.ceil(left / 1000));
      } else {
        setRemaining(null);
      }
    }, 1000);

    return () => {
      events.forEach((e) => window.removeEventListener(e, markActive));
      window.clearInterval(timer);
    };
  }, [isAuthenticated]);

  if (remaining === null) return null;

  return (
    <div className="fixed bottom-6 left-1/2 z-[90] w-[min(26rem,calc(100vw-2.5rem))] -translate-x-1/2 rounded-xl border border-status-warn/40 bg-popover/97 px-4 py-3.5 shadow-card-lg backdrop-blur">
      <div className="flex items-start gap-3">
        <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-status-warn" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium">会话即将超时</p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            空闲 {remaining} 秒后将自动退出登录。继续操作即可延时会话。
          </p>
        </div>
      </div>
    </div>
  );
}

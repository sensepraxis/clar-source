import * as React from "react";
import { CheckCircle2, Info, TriangleAlert, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastTone = "info" | "success" | "warn" | "error";

export interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  detail?: string;
}

interface ToastContextValue {
  push: (tone: ToastTone, title: string, detail?: string) => void;
  success: (title: string, detail?: string) => void;
  error: (title: string, detail?: string) => void;
  info: (title: string, detail?: string) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

let seq = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);

  const remove = React.useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = React.useCallback(
    (tone: ToastTone, title: string, detail?: string) => {
      const id = seq++;
      setItems((prev) => [...prev, { id, tone, title, detail }]);
      window.setTimeout(() => remove(id), tone === "error" ? 6500 : 3800);
    },
    [remove],
  );

  const value = React.useMemo<ToastContextValue>(
    () => ({
      push,
      success: (t, d) => push("success", t, d),
      error: (t, d) => push("error", t, d),
      info: (t, d) => push("info", t, d),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[min(24rem,calc(100vw-2.5rem))] flex-col gap-2">
        {items.map((t) => (
          <ToastCard key={t.id} item={t} onClose={() => remove(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({
  item,
  onClose,
}: {
  item: ToastItem;
  onClose: () => void;
}) {
  const Icon =
    item.tone === "success"
      ? CheckCircle2
      : item.tone === "error"
        ? XCircle
        : item.tone === "warn"
          ? TriangleAlert
          : Info;

  const color =
    item.tone === "success"
      ? "#059669"
      : item.tone === "error"
        ? "#dc2626"
        : item.tone === "warn"
          ? "#d97706"
          : "#0284c7";

  return (
    <div
      className="animate-slide-in-right pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-popover/97 px-3.5 py-3 shadow-card-lg backdrop-blur"
      role="status"
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color }} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium leading-snug">{item.title}</p>
        {item.detail && (
          <p className="mt-1 text-[12px] leading-relaxed break-words text-muted-foreground">
            {item.detail}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
        aria-label="关闭提示"
      >
        <XCircle className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** 在组件里取 toast 能力。 */
export function useToast(): ToastContextValue {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    // Provider 缺失时降级为 no-op，避免整页崩溃
    return {
      push: () => undefined,
      success: () => undefined,
      error: () => undefined,
      info: () => undefined,
    };
  }
  return ctx;
}

export const toastToneClass = (tone: ToastTone) =>
  cn(
    tone === "success" && "text-status-done",
    tone === "error" && "text-status-danger",
    tone === "warn" && "text-status-warn",
    tone === "info" && "text-status-info",
  );

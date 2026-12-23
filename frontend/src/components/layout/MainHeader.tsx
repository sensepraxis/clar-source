/**
 * 工作台顶栏 —— 面包屑、全局操作区、当前用户菜单。
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Menu,
  LogOut,
  ChevronDown,
  UserCircle2,
  KeyRound,
  LifeBuoy,
} from "lucide-react";

import { logout as apiLogout } from "@/api/auth";
import { useToast } from "@/components/ui/toast";
import { getDisplayName, getRole, getUsername, logout } from "@/lib/auth";

export function MainHeader({
  title,
  subtitle,
  breadcrumb,
  onMenu,
  actions,
}: {
  title: string;
  subtitle?: string;
  breadcrumb?: { label: string; to?: string }[];
  onMenu?: () => void;
  actions?: ReactNode;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const username = getUsername() ?? "";
  const displayName = getDisplayName() ?? username;
  const role = getRole();

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, [menuOpen]);

  async function onLogout() {
    try {
      await apiLogout();
    } catch {
      /* 即使后端调用失败，也要清理本地会话 */
    }
    logout();
    toast.info("已退出登录");
    navigate("/", { replace: true });
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-md sm:px-6">
      {onMenu && (
        <button
          type="button"
          onClick={onMenu}
          aria-label="打开导航"
          className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
      )}

      <div className="min-w-0 flex-1">
        {breadcrumb && breadcrumb.length > 0 && (
          <nav className="mb-0.5 flex items-center gap-1 text-[11.5px] text-muted-foreground">
            {breadcrumb.map((b, i) => (
              <span key={`${b.label}-${i}`} className="flex items-center gap-1">
                {i > 0 && <span className="opacity-50">/</span>}
                {b.to ? (
                  <Link to={b.to} className="transition-colors hover:text-foreground">
                    {b.label}
                  </Link>
                ) : (
                  <span>{b.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <div className="flex items-baseline gap-2.5">
          <h1 className="truncate text-[15px] font-semibold leading-tight">
            {title}
          </h1>
          {subtitle && (
            <span className="hidden truncate text-[12px] text-muted-foreground sm:inline">
              {subtitle}
            </span>
          )}
        </div>
      </div>

      {actions}

      {/* 用户菜单 */}
      <div className="relative" ref={ref}>
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="flex items-center gap-2 rounded-lg border border-transparent px-1.5 py-1 transition-colors hover:bg-accent"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/15 text-[12px] font-medium text-brand">
            {displayName.slice(0, 1) || "澄"}
          </span>
          <span className="hidden min-w-0 flex-col items-start sm:flex">
            <span className="max-w-[8rem] truncate text-[12.5px] leading-tight">
              {displayName}
            </span>
            <span className="text-[10.5px] leading-tight text-muted-foreground">
              {role === "admin" ? "管理员" : "操作员"}
            </span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </button>

        {menuOpen && (
          <div className="animate-in absolute right-0 top-[calc(100%+6px)] z-50 w-48 overflow-hidden rounded-xl border bg-popover py-1 shadow-card-lg">
            <div className="border-b px-3 py-2">
              <p className="truncate text-[12.5px] font-medium">{displayName}</p>
              <p className="truncate text-[11px] text-muted-foreground">
                {username} · {role === "admin" ? "管理员" : "操作员"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                navigate("/app/settings");
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-[12.5px] transition-colors hover:bg-accent"
            >
              <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
              修改密码 / 设置
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                navigate("/app/subjects");
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-[12.5px] transition-colors hover:bg-accent"
            >
              <UserCircle2 className="h-3.5 w-3.5 text-muted-foreground" />
              主体目录
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                toast.info("如需帮助请联系系统管理员");
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-[12.5px] transition-colors hover:bg-accent"
            >
              <LifeBuoy className="h-3.5 w-3.5 text-muted-foreground" />
              使用帮助
            </button>
            <div className="border-t">
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center gap-2 px-3 py-2 text-[12.5px] text-status-danger transition-colors hover:bg-destructive/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                退出登录
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

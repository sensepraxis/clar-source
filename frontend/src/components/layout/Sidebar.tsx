/**
 * 工作台侧边导航。
 *
 * 结构：一级分组（监测 / 预警 / 溯源 / 配置）+ 五个环节作为二级入口。
 * 侧栏只负责导航，徽标数字（待处理预警数）由父组件通过 props 注入。
 */
import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Boxes,
  TriangleAlert,
  GitBranch,
  Building2,
  Settings,
  FlaskConical,
  Database,
  ChevronRight,
} from "lucide-react";

import { BrandMark } from "@/components/BrandMark";
import { cn } from "@/lib/utils";
import { useMeta } from "@/lib/meta";

export interface NavGroup {
  key: string;
  label: string;
  icon: typeof LayoutDashboard;
  items: { to: string; label: string; icon?: typeof LayoutDashboard }[];
}

export function Sidebar({
  open,
  onClose,
  alertCount,
}: {
  open: boolean;
  onClose: () => void;
  alertCount: number;
}) {
  const { stages } = useMeta();

  const groups: NavGroup[] = [
    {
      key: "monitor",
      label: "监测",
      icon: Boxes,
      items: [
        { to: "/app", label: "总览看板", icon: LayoutDashboard },
        ...stages.map((s) => ({
          to: `/app/stage/${s.key}`,
          label: s.label,
          icon: Boxes,
        })),
        { to: "/app/drugs", label: "药品字典", icon: Database },
      ],
    },
    {
      key: "alert",
      label: "预警",
      icon: TriangleAlert,
      items: [{ to: "/app/alerts", label: "预警中心", icon: TriangleAlert }],
    },
    {
      key: "trace",
      label: "溯源",
      icon: GitBranch,
      items: [
        { to: "/app/trace", label: "溯源追踪", icon: GitBranch },
        { to: "/app/subjects", label: "主体目录", icon: Building2 },
      ],
    },
    {
      key: "config",
      label: "配置",
      icon: Settings,
      items: [{ to: "/app/settings", label: "系统设置", icon: Settings }],
    },
  ];

  return (
    <>
      {/* 移动端遮罩 */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/30 backdrop-blur-[2px] lg:hidden"
          onClick={onClose}
          aria-hidden
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r bg-sidebar transition-transform duration-200 lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {/* 品牌区 */}
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b px-4">
          <BrandMark className="h-7 w-7" />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold leading-tight">
              澄源
            </p>
            <p className="truncate text-[11px] leading-tight text-muted-foreground">
              药残监测 · 全链条
            </p>
          </div>
        </div>

        {/* 导航 */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3">
          {groups.map((group) => (
            <div key={group.key} className="mb-4">
              <p className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon ?? group.icon;
                  const isAlert = item.to === "/app/alerts";
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === "/app"}
                        onClick={onClose}
                        className={({ isActive }) =>
                          cn(
                            "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors",
                            isActive
                              ? "bg-brand/12 font-medium text-brand"
                              : "text-sidebar-muted-foreground hover:bg-accent hover:text-foreground",
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                isActive
                                  ? "text-brand"
                                  : "text-muted-foreground/80",
                              )}
                            />
                            <span className="min-w-0 flex-1 truncate">
                              {item.label}
                            </span>
                            {isAlert && alertCount > 0 && (
                              <span className="shrink-0 rounded-full bg-status-danger/15 px-1.5 py-0.5 font-mono text-[10.5px] text-status-danger">
                                {alertCount}
                              </span>
                            )}
                            <ChevronRight
                              className={cn(
                                "h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity",
                                isActive ? "opacity-60" : "group-hover:opacity-40",
                              )}
                            />
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* 底部信息 */}
        <div className="shrink-0 border-t px-4 py-3">
          <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <FlaskConical className="h-3.5 w-3.5" />
            <span>字典驱动 · 模板同步</span>
          </div>
        </div>
      </aside>
    </>
  );
}

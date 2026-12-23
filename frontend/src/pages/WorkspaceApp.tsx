/**
 * 工作台外壳 —— 侧栏 + 顶栏 + 路由出口。
 *
 * 路由（全部在 `/app` 之下，受登录守卫保护）：
 *   /app                 总览看板
 *   /app/stage/:stage    五环节数据管理
 *   /app/drugs           药品字典
 *   /app/alerts          预警中心
 *   /app/trace           溯源追踪（候选确认 / 逆向路径 / 日志）
 *   /app/subjects        主体目录
 *   /app/settings        系统设置（账号 / 关联规则 / 密码）
 */
import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import { Sidebar } from "@/components/layout/Sidebar";
import { MainHeader } from "@/components/layout/MainHeader";
import { MetaProvider, useMeta } from "@/lib/meta";
import { fetchAlerts } from "@/api";

import DashboardPage from "./DashboardPage";
import StageDataPage from "./StageDataPage";
import DrugDictPage from "./DrugDictPage";
import AlertsPage from "./AlertsPage";
import TracePage from "./TracePage";
import SubjectsPage from "./SubjectsPage";
import SettingsPage from "./SettingsPage";

/** 各路由页面的标题（顶栏用）。 */
function usePageMeta() {
  const location = useLocation();
  const { stageMap } = useMeta();

  if (location.pathname === "/app" || location.pathname === "/app/") {
    return { title: "总览看板", subtitle: "全链条监测概况" };
  }
  const stageMatch = location.pathname.match(/^\/app\/stage\/([a-z_]+)/);
  if (stageMatch) {
    const s = stageMap[stageMatch[1]];
    return {
      title: `${s?.label ?? stageMatch[1]} · 数据管理`,
      subtitle: s?.description,
      breadcrumb: [
        { label: "监测", to: "/app" },
        { label: s?.label ?? stageMatch[1] },
      ],
    };
  }
  const map: Record<string, { title: string; subtitle: string; label: string }> = {
    "/app/drugs": {
      title: "药品字典",
      subtitle: "检测参数与限量依据",
      label: "监测",
    },
    "/app/alerts": {
      title: "预警中心",
      subtitle: "超标、禁用药与临限告警处置",
      label: "预警",
    },
    "/app/trace": {
      title: "溯源追踪",
      subtitle: "候选关联确认与逆向路径回溯",
      label: "溯源",
    },
    "/app/subjects": {
      title: "主体目录",
      subtitle: "被抽样单位与生产流通主体",
      label: "溯源",
    },
    "/app/settings": {
      title: "系统设置",
      subtitle: "账号、关联规则与安全",
      label: "配置",
    },
  };
  const hit = map[location.pathname];
  if (hit) {
    return {
      title: hit.title,
      subtitle: hit.subtitle,
      breadcrumb: [{ label: hit.label, to: "/app" }],
    };
  }
  return { title: "工作台", subtitle: "" };
}

export default function WorkspaceApp() {
  return (
    <MetaProvider>
      <WorkspaceShell />
    </MetaProvider>
  );
}

function WorkspaceShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [alertCount, setAlertCount] = useState(0);
  const location = useLocation();
  const pageMeta = usePageMeta();

  const refreshAlertCount = useCallback(async () => {
    try {
      const res = await fetchAlerts({ status: "open", page_size: 1 });
      setAlertCount(res.stats?.open ?? 0);
    } catch {
      /* 徽标数字失败不影响主流程 */
    }
  }, []);

  useEffect(() => {
    refreshAlertCount();
  }, [refreshAlertCount, location.pathname]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        alertCount={alertCount}
      />

      <div className="lg:pl-[248px]">
        <MainHeader
          title={pageMeta.title}
          subtitle={pageMeta.subtitle}
          breadcrumb={pageMeta.breadcrumb}
          onMenu={() => setSidebarOpen(true)}
        />

        <main className="px-4 py-5 sm:px-6 sm:py-6">
          <Routes>
            <Route index element={<DashboardPage />} />
            <Route path="stage/:stage" element={<StageDataPage />} />
            <Route path="drugs" element={<DrugDictPage />} />
            <Route path="alerts" element={<AlertsPage />} />
            <Route path="trace" element={<TracePage />} />
            <Route path="subjects" element={<SubjectsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/app" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

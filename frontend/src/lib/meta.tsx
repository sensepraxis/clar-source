/**
 * 应用元信息 Context —— 环节定义、判定规则等静态配置。
 *
 * 只在启动时拉一次 `/meta`，全局共享给所有页面，
 * 避免每个页面各拉一遍、也避免各页面硬编码环节名称与颜色。
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { fetchMeta } from "@/api";
import type { AppMeta, StageKey, StageMeta } from "@/types";

const FALLBACK_META: AppMeta = {
  app_name: "澄源",
  stages: [],
  stage_order: [],
  risk_levels: {},
  judgements: ["合格", "不合格", "未判定"],
  subject_types: [],
  link_match_fields: [],
  alert_levels: {},
};

interface MetaContextValue {
  meta: AppMeta;
  loading: boolean;
  stages: StageMeta[];
  stageMap: Record<string, StageMeta>;
  stageLabel: (stage: string) => string;
  stageColor: (stage: string) => string;
  stageOrder: StageKey[];
}

const MetaContext = createContext<MetaContextValue>({
  meta: FALLBACK_META,
  loading: true,
  stages: [],
  stageMap: {},
  stageLabel: (s) => s,
  stageColor: () => "#0e9fae",
  stageOrder: [],
});

export function MetaProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<AppMeta>(FALLBACK_META);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetchMeta()
      .then((data) => {
        if (alive) setMeta(data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo<MetaContextValue>(() => {
    const stageMap: Record<string, StageMeta> = {};
    for (const s of meta.stages ?? []) stageMap[s.key] = s;
    return {
      meta,
      loading,
      stages: meta.stages ?? [],
      stageMap,
      stageLabel: (s) => stageMap[s]?.label ?? s,
      stageColor: (s) => stageMap[s]?.color ?? "#0e9fae",
      stageOrder: meta.stage_order ?? [],
    };
  }, [meta, loading]);

  return <MetaContext.Provider value={value}>{children}</MetaContext.Provider>;
}

export function useMeta() {
  return useContext(MetaContext);
}

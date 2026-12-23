/** 业务 API 汇总入口。 */
import { http } from "./http";

export { http };

import type {
  AlertList,
  AppMeta,
  CandidateResult,
  DetectionRecord,
  DrugItem,
  ImportPreview,
  ImportResult,
  ImportTemplate,
  LinkRule,
  Overview,
  Paged,
  StageStats,
  Subject,
  SubjectList,
  TraceLink,
  TraceLog,
  TracePath,
} from "@/types";

// ─── 元信息 ─────────────────────────────────────────────────────────────────

export async function fetchMeta(): Promise<AppMeta> {
  return http.get<AppMeta>("/meta");
}

export async function fetchHealth(): Promise<{ ok: boolean; app: string }> {
  return http.get<{ ok: boolean; app: string }>("/health");
}

// ─── 药品字典 ───────────────────────────────────────────────────────────────

export async function fetchDrugs(): Promise<DrugItem[]> {
  return http.get<DrugItem[]>("/drugs");
}

export async function createDrug(
  payload: Record<string, unknown>,
): Promise<DrugItem> {
  return http.post<DrugItem>("/drugs", payload);
}

export async function updateDrug(
  code: string,
  payload: Record<string, unknown>,
): Promise<DrugItem> {
  return http.patch<DrugItem>(`/drugs/${code}`, payload);
}

export async function deleteDrug(code: string): Promise<{ ok: boolean }> {
  return http.delete<{ ok: boolean }>(`/drugs/${code}`);
}

export async function rescanAlerts(): Promise<{
  ok: boolean;
  alerts_created: number;
}> {
  return http.post<{ ok: boolean; alerts_created: number }>("/drugs/rescan");
}

// ─── 检测数据 ───────────────────────────────────────────────────────────────

export async function fetchRecords(
  params: Record<string, unknown>,
): Promise<Paged<DetectionRecord>> {
  return http.get<Paged<DetectionRecord>>("/records", { params });
}

export async function fetchRecord(id: number): Promise<DetectionRecord> {
  return http.get<DetectionRecord>(`/records/${id}`);
}

export async function createRecord(
  payload: Record<string, unknown>,
): Promise<DetectionRecord> {
  return http.post<DetectionRecord>("/records", payload);
}

export async function updateRecord(
  id: number,
  payload: Record<string, unknown>,
): Promise<DetectionRecord> {
  return http.patch<DetectionRecord>(`/records/${id}`, payload);
}

export async function deleteRecord(id: number): Promise<{ ok: boolean }> {
  return http.delete<{ ok: boolean }>(`/records/${id}`);
}

export async function bulkDeleteRecords(
  ids: number[],
): Promise<{ ok: boolean; deleted: number }> {
  return http.post<{ ok: boolean; deleted: number }>(
    "/records/bulk-delete",
    { ids },
  );
}

// ─── 导入导出 ───────────────────────────────────────────────────────────────

export async function fetchImportTemplate(
  stage: string,
): Promise<ImportTemplate> {
  return http.get<ImportTemplate>(`/stages/${stage}/import-template`);
}

export async function previewImport(
  stage: string,
  file: File,
): Promise<ImportPreview> {
  const form = new FormData();
  form.append("file", file);
  return http.post<ImportPreview>(`/stages/${stage}/import/preview`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export async function importRecords(
  stage: string,
  file: File,
): Promise<ImportResult> {
  const form = new FormData();
  form.append("file", file);
  return http.post<ImportResult>(`/stages/${stage}/import`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

/** 下载 Excel 模板 —— 返回 Blob 与服务端建议文件名 */
export async function downloadTemplate(stage: string) {
  return http.getBlob(
    `/stages/${stage}/import-template.xlsx`,
    undefined,
    `${stage}-导入模板.xlsx`,
  );
}

export async function exportRecords(stage: string, ids?: number[]) {
  return http.getBlob(
    `/stages/${stage}/export`,
    ids && ids.length ? { ids: ids.join(",") } : undefined,
    `${stage}-检测数据.xlsx`,
  );
}

// ─── 主体 ───────────────────────────────────────────────────────────────────

export async function fetchSubjects(
  params: Record<string, unknown>,
): Promise<SubjectList> {
  return http.get<SubjectList>("/subjects", { params });
}

export async function fetchSubject(id: number): Promise<Subject> {
  return http.get<Subject>(`/subjects/${id}`);
}

export async function createSubject<T extends object>(
  payload: T,
): Promise<Subject> {
  return http.post<Subject, T>("/subjects", payload);
}

export async function updateSubject<T extends object>(
  id: number,
  payload: T,
): Promise<Subject> {
  return http.patch<Subject, T>(`/subjects/${id}`, payload);
}

export async function deleteSubject(id: number): Promise<{ ok: boolean }> {
  return http.delete<{ ok: boolean }>(`/subjects/${id}`);
}

// ─── 统计 ───────────────────────────────────────────────────────────────────

export async function fetchOverview(months = 12): Promise<Overview> {
  return http.get<Overview>("/stats/overview", { params: { months } });
}

export async function fetchStageStats(
  stage: string,
  months = 12,
): Promise<StageStats> {
  return http.get<StageStats>(`/stats/stage/${stage}`, { params: { months } });
}

// ─── 预警 ───────────────────────────────────────────────────────────────────

export async function fetchAlerts(
  params: Record<string, unknown>,
): Promise<AlertList> {
  return http.get<AlertList>("/alerts", { params });
}

export async function handleAlert(
  id: number,
  payload: { status: string; note?: string },
): Promise<Record<string, unknown>> {
  return http.post<Record<string, unknown>>(`/alerts/${id}/handle`, payload);
}

// ─── 溯源 ───────────────────────────────────────────────────────────────────

export async function fetchLinkRules(): Promise<LinkRule[]> {
  return http.get<LinkRule[]>("/trace/rules");
}

export async function createLinkRule(
  payload: Record<string, unknown>,
): Promise<LinkRule> {
  return http.post<LinkRule>("/trace/rules", payload);
}

export async function updateLinkRule(
  id: number,
  payload: Record<string, unknown>,
): Promise<LinkRule> {
  return http.patch<LinkRule>(`/trace/rules/${id}`, payload);
}

export async function deleteLinkRule(id: number): Promise<{ ok: boolean }> {
  return http.delete<{ ok: boolean }>(`/trace/rules/${id}`);
}

export async function fetchCandidates(
  params: Record<string, unknown>,
): Promise<CandidateResult> {
  return http.get<CandidateResult>("/trace/candidates", { params });
}

export async function fetchLinks(
  params: Record<string, unknown>,
): Promise<Paged<TraceLink>> {
  return http.get<Paged<TraceLink>>("/trace/links", { params });
}

export async function createTraceLink(
  payload: Record<string, unknown>,
): Promise<TraceLink> {
  return http.post<TraceLink>("/trace/links", payload);
}

export async function confirmTraceLink(id: number): Promise<TraceLink> {
  return http.post<TraceLink>(`/trace/links/${id}/confirm`);
}

export async function rejectTraceLink(
  id: number,
  note?: string,
): Promise<{ ok: boolean }> {
  return http.post<{ ok: boolean }>(`/trace/links/${id}/reject`, { note });
}

export async function unlinkTrace(
  id: number,
  note?: string,
): Promise<{ ok: boolean }> {
  return http.delete<{ ok: boolean }>(`/trace/links/${id}`, {
    data: { note },
  });
}

export async function fetchTraceLogs(
  params: Record<string, unknown>,
): Promise<Paged<TraceLog>> {
  return http.get<Paged<TraceLog>>("/trace/logs", { params });
}

export async function fetchTracePath(recordId: number): Promise<TracePath> {
  return http.get<TracePath>(`/trace/path/${recordId}`);
}

export async function fetchMarketEntries(): Promise<
  Paged<DetectionRecord> & { items: (DetectionRecord & { has_upstream?: number })[] }
> {
  return http.get<Paged<DetectionRecord> & {
    items: (DetectionRecord & { has_upstream?: number })[];
  }>("/trace/market-entries");
}

// ─── 账号 ───────────────────────────────────────────────────────────────────

export async function fetchUsers(): Promise<
  (import("@/types").UserInfo)[]
> {
  return http.get<import("@/types").UserInfo[]>("/users");
}

export async function createUser(
  payload: Record<string, unknown>,
): Promise<import("@/types").UserInfo> {
  return http.post<import("@/types").UserInfo>("/users", payload);
}

export async function updateUser(
  username: string,
  payload: Record<string, unknown>,
): Promise<import("@/types").UserInfo> {
  return http.patch<import("@/types").UserInfo>(`/users/${username}`, payload);
}

export async function setUserPassword(
  username: string,
  password: string,
): Promise<{ ok: boolean }> {
  return http.post<{ ok: boolean }>(`/users/${username}/password`, { password });
}

export async function deleteUser(
  username: string,
): Promise<{ ok: boolean }> {
  return http.delete<{ ok: boolean }>(`/users/${username}`);
}

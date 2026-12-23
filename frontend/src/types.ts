/**
 * 全局类型定义 —— 与后端 API 返回结构一一对应。
 */

// ─── 环节 ───────────────────────────────────────────────────────────────────

export type StageKey =
  | "seedling"
  | "aquaculture"
  | "processing"
  | "storage"
  | "market";

export interface StageField {
  key: string;
  label: string;
  width?: number;
  sticky?: boolean;
}

export interface StatCaliber {
  denominator: string;
  summary: string;
  metrics: { key: string; label: string; unit: string }[];
}

export interface StageMeta {
  key: StageKey;
  label: string;
  short: string;
  color: string;
  description: string;
  list_fields: StageField[];
  import_extra_columns: string[];
  stat_caliber: StatCaliber;
}

export interface RiskLevelMeta {
  label: string;
  tone: string;
  color: string;
  order: number;
}

// ─── 药品字典 ───────────────────────────────────────────────────────────────

export interface DrugItem {
  id: number;
  code: string;
  name: string;
  aliases: string;
  category: string;
  unit: string;
  limit_value: number | null;
  limit_basis: string;
  is_forbidden: number;
  detection_method: string;
  sort_order: number;
  enabled: number;
  created_at: string;
  updated_at: string;
}

// ─── 检测数据 ───────────────────────────────────────────────────────────────

export interface DrugResult {
  value: number | null;
  nd: boolean;
}

export interface DrugItemView {
  code: string;
  name: string;
  value: number | null;
  nd: boolean;
  unit: string;
  limit: number | null;
  forbidden: boolean;
  exceed: boolean;
}

export interface ExceedItem {
  code: string;
  name: string;
  value: number | null;
  limit: number | null;
  ratio: number | null;
  forbidden: boolean;
  unit: string;
}

export type RiskLevel = "normal" | "watch" | "warn" | "severe";
export type Judgement = "合格" | "不合格" | "未判定";

export interface DetectionRecord {
  id: number;
  record_no: string;
  stage: StageKey;
  sample_no: string;
  sample_name: string;
  sample_date: string;
  subject_id: number | null;
  subject_name: string;
  species: string;
  origin: string;
  batch_no: string;
  quantity: number | null;
  quantity_unit: string;
  drug_results: Record<string, DrugResult>;
  drug_items: DrugItemView[];
  judgement: Judgement;
  risk_level: RiskLevel;
  exceed_items: ExceedItem[];
  report_no: string;
  detector: string;
  remark: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  extras: Record<string, string>;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  stage?: StageKey;
  stage_meta?: StageMeta;
}

export interface RecordQuery {
  stage: StageKey;
  keyword?: string;
  judgement?: string;
  risk_level?: string;
  subject_id?: number | null;
  species?: string;
  date_from?: string;
  date_to?: string;
  drug_code?: string;
  page?: number;
  page_size?: number;
}

// ─── 导入模板 ───────────────────────────────────────────────────────────────

export interface ImportColumn {
  key: string;
  label: string;
  type: "text" | "drug";
  required?: boolean;
  unit?: string;
  limit?: number | null;
  forbidden?: boolean;
  note?: string;
}

export interface ImportTemplate {
  stage: StageKey;
  stage_label: string;
  columns: ImportColumn[];
  sample_row: Record<string, string>;
  caliber: StatCaliber;
  instructions: string[];
}

export interface ImportPreview {
  stage: StageKey;
  filename: string;
  header: string[];
  row_count: number;
  mapped_columns: { index: number; header: string; field: string }[];
  drug_columns: { index: number; header: string; code: string; name: string }[];
  unknown_columns: string[];
}

export interface ImportResult {
  inserted: number;
  skipped: number;
  errors: { row: number; field: string; message: string; level: string }[];
  total_rows: number;
  drug_columns: number;
}

// ─── 统计 ───────────────────────────────────────────────────────────────────

export interface NameValue {
  name: string;
  value: number;
}

export interface TrendPoint {
  month: string;
  total: number;
  passed: number;
  failed: number;
  pass_rate: number;
}

export interface StageStatRow {
  stage: StageKey;
  label: string;
  full_label: string;
  color: string;
  total: number;
  passed: number;
  failed: number;
  pass_rate: number;
  exceed_count: number;
  forbidden_count: number;
  caliber: StatCaliber;
}

export interface RiskDistribution {
  level: RiskLevel;
  label: string;
  color: string;
  count: number;
}

export interface DrugOverviewRow {
  code: string;
  name: string;
  unit: string;
  category: string;
  forbidden: boolean;
  limit: number | null;
  detected: number;
  exceeded: number;
}

export interface StageTrendRow {
  month: string;
  seedling: number;
  aquaculture: number;
  processing: number;
  storage: number;
  market: number;
  [key: string]: string | number;
}

export interface Overview {
  metrics: {
    total: number;
    passed: number;
    failed: number;
    pass_rate: number;
    exceed_rate: number;
    subject_count: number;
    recent_30d: number;
    recent_failed: number;
  };
  stages: StageStatRow[];
  overall_trend: TrendPoint[];
  stage_trend: StageTrendRow[];
  drug_overview: DrugOverviewRow[];
  risk_distribution: RiskDistribution[];
  region_rank: NameValue[];
  species_rank: NameValue[];
  subject_top: NameValue[];
}

export interface StageStats {
  stage: StageKey;
  stage_label: string;
  stage_color: string;
  caliber: StatCaliber;
  metrics: Record<string, number>;
  risk_distribution: RiskDistribution[];
  judgement_distribution: NameValue[];
  trend: TrendPoint[];
  exceed_rank: { code: string; count: number }[];
  species_distribution: NameValue[];
  region_distribution: NameValue[];
}

// ─── 预警 ───────────────────────────────────────────────────────────────────

export interface AlertItem {
  id: number;
  record_id: number;
  level: "severe" | "warn" | "watch";
  level_label: string;
  alert_type: "forbidden" | "exceed" | "near_limit" | "trace_spread";
  title: string;
  detail: string;
  drug_code: string;
  stage: StageKey;
  stage_label: string;
  subject_id: number | null;
  subject_name: string;
  record_no: string;
  sample_name: string;
  sample_date: string;
  status: "open" | "handled" | "ignored";
  handler: string;
  handled_at: string;
  handle_note: string;
  created_at: string;
}

export interface AlertList extends Paged<AlertItem> {
  stats: {
    open: number;
    severe: number;
    warn: number;
    watch: number;
    handled: number;
    total: number;
  };
}

// ─── 主体 ───────────────────────────────────────────────────────────────────

export interface Subject {
  id: number;
  name: string;
  subject_type: string;
  credit_code: string;
  region: string;
  address: string;
  contact: string;
  phone: string;
  chain_name: string;
  chain_role: string;
  remark: string;
  record_count?: number;
  failed_count?: number;
  stage?: string;
  stage_label?: string;
  records?: DetectionRecord[];
  created_at: string;
  updated_at: string;
}

export interface SubjectList extends Paged<Subject> {
  chains: string[];
  subject_types: string[];
}

// ─── 溯源 ───────────────────────────────────────────────────────────────────

export interface LinkRule {
  id: number;
  name: string;
  from_stage: StageKey;
  to_stage: StageKey;
  match_fields: string[];
  match_mode: "all" | "any";
  enabled: number;
  priority: number;
  description: string;
  from_stage_label: string;
  to_stage_label: string;
  created_at: string;
  updated_at: string;
}

export interface TraceRecordView {
  id: number;
  record_no: string;
  stage: StageKey;
  stage_label: string;
  sample_no: string;
  sample_name: string;
  sample_date: string;
  subject_name: string;
  species: string;
  batch_no: string;
  judgement: Judgement;
  risk_level: RiskLevel;
  exceed_items: ExceedItem[];
  detector: string;
  link_id?: number;
  matched_fields?: string[];
  depth?: number;
  has_upstream?: number;
}

export interface TraceCandidate {
  from: TraceRecordView;
  to: TraceRecordView;
  rule_id: number | null;
  rule_name: string;
  match_fields: string[];
  match_score: number;
  existing_link_id: number | null;
  existing_status: string | null;
}

export interface CandidateResult {
  items: TraceCandidate[];
  total: number;
  rules: LinkRule[];
}

export interface TraceLink {
  id: number;
  status: "pending" | "confirmed" | "rejected";
  rule_id: number | null;
  rule_name: string;
  match_score: number;
  matched_fields: string[];
  note: string;
  confirmed_by: string;
  confirmed_at: string;
  created_at: string;
  from: TraceRecordView | null;
  to: TraceRecordView | null;
}

export interface TraceLog {
  id: number;
  action: string;
  action_label: string;
  link_id: number | null;
  from_record_id: number | null;
  to_record_id: number | null;
  from_stage: string;
  to_stage: string;
  from_stage_label: string;
  to_stage_label: string;
  operator: string;
  detail: string;
  created_at: string;
}

export interface TracePath {
  start: TraceRecordView;
  chain: TraceRecordView[];
  upstream: TraceRecordView[];
  downstream: TraceRecordView[];
  summary: {
    link_count: number;
    stage_count: number;
    complete: boolean;
    missing_stages: StageKey[];
    worst_risk: RiskLevel;
    risk_counts: Record<string, number>;
    residue_spread: boolean;
    failed_stages: string[];
  };
}

// ─── 元信息 ─────────────────────────────────────────────────────────────────

export interface AppMeta {
  app_name: string;
  stages: StageMeta[];
  stage_order: StageKey[];
  risk_levels: Record<string, RiskLevelMeta>;
  judgements: Judgement[];
  subject_types: string[];
  link_match_fields: { key: string; label: string }[];
  alert_levels: Record<string, { label: string; color: string }>;
}

export interface UserInfo {
  username: string;
  display_name: string;
  role: "admin" | "operator";
  role_label?: string;
  enabled?: boolean;
  builtin?: boolean;
  created_at?: string;
  last_login_at?: string | null;
}

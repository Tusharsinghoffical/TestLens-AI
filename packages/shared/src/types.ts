export type OrgRole = 'admin' | 'tester';

export type SessionStatus =
  'created' | 'recording' | 'uploading' | 'processing' | 'completed' | 'failed';

export type AssetKind =
  | 'recording'
  | 'analysis_video'
  | 'audio_chunk'
  | 'keyframe'
  | 'screenshot'
  | 'report_pdf'
  | 'console';

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type StepStatus = 'pending' | 'running' | 'done' | 'failed';

export type Platform = 'google_meet' | 'zoom' | 'teams' | 'other';

export type IssueStatus = 'open' | 'confirmed' | 'dismissed' | 'fixed';

export type FindingSource = 'frame' | 'screenshot' | 'transcript' | 'correlation';

export type StepName =
  'transcribe' | 'frames' | 'shots' | 'correlate' | 'dedupe' | 'report' | 'finalize';

export type AiLogStatus = 'ok' | 'error' | 'cached';

export type ErrorSource = 'web' | 'edge' | 'desktop' | 'extension';

export type AnalysisMode = 'quick' | 'standard' | 'deep';

export interface OrganizationRow {
  id: string;
  name: string;
  slug: string | null;
  retention_days: number;
  monthly_ai_budget_usd: number;
  analysis_mode: AnalysisMode;
  max_concurrent_jobs: number;
  storage_quota_mb: number;
  delete_media_after_report: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProfileRow {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface MembershipRow {
  id: string;
  org_id: string;
  user_id: string;
  role: OrgRole;
  created_at: string;
}

export interface ProjectRow {
  id: string;
  org_id: string;
  name: string;
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SessionRow {
  id: string;
  org_id: string;
  project_id: string | null;
  user_id: string;
  title: string;
  meeting_url: string;
  platform: Platform;
  status: SessionStatus;
  analysis_mode?: AnalysisMode;
  consent_confirmed: boolean;
  started_at: string | null;
  ended_at: string | null;
  duration_sec: number | null;
  delete_after: string | null;
  created_at: string;
  updated_at: string;
}

export interface SessionAssetRow {
  id: string;
  session_id: string;
  org_id: string;
  kind: AssetKind;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  offset_ms: number;
  duration_ms: number | null;
  label: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface TranscriptSegmentRow {
  id: string;
  session_id: string;
  org_id: string;
  asset_id: string | null;
  speaker: string | null;
  start_ms: number;
  end_ms: number;
  text: string;
  confidence: number | null;
  created_at: string;
}

export interface FindingRow {
  id: string;
  session_id: string;
  org_id: string;
  source: FindingSource;
  category: string;
  title: string;
  description: string;
  severity: Severity;
  confidence: number;
  at_ms: number;
  evidence_refs: string[];
  created_at: string;
}

export interface ReportRow {
  id: string;
  session_id: string;
  org_id: string;
  summary: string;
  technical_analysis: string;
  recommendations: string;
  markdown: string;
  pdf_storage_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface IssueRow {
  id: string;
  session_id: string;
  report_id: string | null;
  org_id: string;
  title: string;
  description: string;
  severity: Severity;
  confidence: number;
  status: IssueStatus;
  steps_to_reproduce: string[];
  suggested_fix: string | null;
  at_ms: number;
  created_at: string;
  updated_at: string;
}

export interface IssueEvidenceRow {
  id: string;
  issue_id: string;
  org_id: string;
  asset_id: string | null;
  segment_id: string | null;
  offset_ms: number;
  note: string | null;
  created_at: string;
}

export interface AnalysisJobRow {
  id: string;
  session_id: string;
  org_id: string;
  status: StepStatus;
  progress_pct: number;
  last_error: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobStepRow {
  id: string;
  job_id: string;
  session_id: string;
  org_id: string;
  step_name: StepName;
  step_order: number;
  status: StepStatus;
  attempts: number;
  max_attempts: number;
  cursor: Record<string, unknown>;
  locked_at: string | null;
  last_error: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AiLogRow {
  id: string;
  org_id: string | null;
  session_id: string | null;
  task: string;
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  latency_ms: number;
  cost_usd: number;
  status: AiLogStatus;
  attempt: number;
  error_code: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  org_id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface RateLimitRow {
  key: string;
  count: number;
  window_start: string;
}

export interface AiCacheRow {
  cache_key: string;
  task: string;
  provider: string;
  model: string;
  response_json: unknown;
  expires_at: string;
  created_at: string;
}

export interface ApiLogRow {
  id: string;
  request_id: string;
  org_id: string | null;
  user_id: string | null;
  method: string;
  path: string;
  status_code: number;
  latency_ms: number;
  created_at: string;
}

export interface ErrorEventRow {
  id: string;
  org_id: string | null;
  user_id: string | null;
  session_id: string | null;
  source: ErrorSource;
  message: string;
  stack: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AiCostDailyRow {
  day: string;
  org_id: string | null;
  provider: string;
  model: string;
  calls: number;
  error_count: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_cost_usd: number;
  avg_latency_ms: number;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
}

export interface ApiErr {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiOk<T> | ApiErr;

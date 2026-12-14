-- 0002_indexes.sql
-- Performance indexes for sessions, assets, full-text transcript search, job steps, and logs.

-- Memberships & projects
create index idx_memberships_user_id on public.memberships (user_id);
create index idx_projects_org_id on public.projects (org_id);

-- Sessions by org, user, status, and date
create index idx_sessions_org_created_at on public.sessions (org_id, created_at desc);
create index idx_sessions_user_created_at on public.sessions (user_id, created_at desc);
create index idx_sessions_org_status_created_at on public.sessions (org_id, status, created_at desc);
create index idx_sessions_delete_after on public.sessions (delete_after)
  where delete_after is not null;

-- Session assets by session + kind + offset
create index idx_session_assets_session_kind_offset
  on public.session_assets (session_id, kind, offset_ms);

-- Transcript segments: timeline lookup + GIN full-text search
create index idx_transcript_segments_session_start
  on public.transcript_segments (session_id, start_ms);
create index idx_transcript_segments_text_gin
  on public.transcript_segments using gin (to_tsvector('english', text));

-- Findings, issues, and issue evidence
create index idx_findings_session_at_ms on public.findings (session_id, at_ms);
create index idx_issues_session_severity_at_ms on public.issues (session_id, severity, at_ms);
create index idx_issues_org_status on public.issues (org_id, status);
create index idx_issue_evidence_issue_id on public.issue_evidence (issue_id);
create index idx_issue_evidence_asset_id on public.issue_evidence (asset_id)
  where asset_id is not null;

-- Analysis jobs and job steps
create index idx_analysis_jobs_session_id on public.analysis_jobs (session_id);
create index idx_analysis_jobs_org_status on public.analysis_jobs (org_id, status);
create index idx_job_steps_status_order_created
  on public.job_steps (status, step_order, created_at)
  where status = 'pending';
create index idx_job_steps_job_order on public.job_steps (job_id, step_order);
create index idx_job_steps_running_locked_at
  on public.job_steps (locked_at)
  where status = 'running';

-- Logs and cache
create index idx_ai_logs_created_at on public.ai_logs (created_at desc);
create index idx_ai_logs_org_created_at on public.ai_logs (org_id, created_at desc);
create index idx_audit_logs_created_at on public.audit_logs (created_at desc);
create index idx_audit_logs_org_created_at on public.audit_logs (org_id, created_at desc);
create index idx_api_logs_created_at on public.api_logs (created_at desc);
create index idx_error_events_created_at on public.error_events (created_at desc);
create index idx_ai_cache_expires_at on public.ai_cache (expires_at);

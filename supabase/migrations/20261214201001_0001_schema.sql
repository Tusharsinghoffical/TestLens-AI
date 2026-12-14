-- 0001_schema.sql
-- Core schema for TestLens AI: extensions, enums, tables, and daily cost view.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.org_role as enum ('admin', 'tester');

create type public.session_status as enum (
  'created',
  'recording',
  'uploading',
  'processing',
  'completed',
  'failed'
);

create type public.asset_kind as enum (
  'recording',
  'analysis_video',
  'audio_chunk',
  'keyframe',
  'screenshot',
  'report_pdf',
  'console'
);

create type public.severity as enum (
  'critical',
  'high',
  'medium',
  'low',
  'info'
);

create type public.step_status as enum (
  'pending',
  'running',
  'done',
  'failed'
);

-- ---------------------------------------------------------------------------
-- Organizations, Profiles, Memberships, Projects
-- ---------------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  slug text unique,
  retention_days integer not null default 30 check (retention_days > 0),
  monthly_ai_budget_usd numeric(10, 2) not null default 25.00 check (monthly_ai_budget_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.org_role not null default 'tester',
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  description text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Sessions & Evidence
-- ---------------------------------------------------------------------------

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  meeting_url text not null check (char_length(trim(meeting_url)) > 0),
  platform text not null default 'other'
    check (platform in ('google_meet', 'zoom', 'teams', 'other')),
  status public.session_status not null default 'created',
  consent_confirmed boolean not null check (consent_confirmed = true),
  started_at timestamptz,
  ended_at timestamptz,
  duration_sec integer generated always as (
    case
      when started_at is not null and ended_at is not null and ended_at >= started_at
        then floor(extract(epoch from (ended_at - started_at)))::integer
      else null
    end
  ) stored,
  delete_after timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_at is null or started_at is null or ended_at >= started_at)
);

create table public.session_assets (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind public.asset_kind not null,
  storage_path text not null check (char_length(trim(storage_path)) > 0),
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  offset_ms integer not null default 0 check (offset_ms >= 0),
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  label text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.transcript_segments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  asset_id uuid references public.session_assets(id) on delete set null,
  speaker text,
  start_ms integer not null check (start_ms >= 0),
  end_ms integer not null check (end_ms >= start_ms),
  text text not null,
  confidence real check (confidence is null or (confidence >= 0 and confidence <= 1)),
  created_at timestamptz not null default now()
);

create table public.findings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  source text not null check (source in ('frame', 'screenshot', 'transcript', 'correlation')),
  category text not null,
  title text not null,
  description text not null,
  severity public.severity not null default 'medium',
  confidence real not null check (confidence >= 0 and confidence <= 1),
  at_ms integer not null check (at_ms >= 0),
  evidence_refs jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.sessions(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  summary text not null,
  technical_analysis text not null,
  recommendations text not null,
  markdown text not null,
  pdf_storage_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  report_id uuid references public.reports(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  description text not null,
  severity public.severity not null default 'medium',
  confidence real not null check (confidence >= 0 and confidence <= 1),
  status text not null default 'open'
    check (status in ('open', 'confirmed', 'dismissed', 'fixed')),
  steps_to_reproduce jsonb not null default '[]'::jsonb,
  suggested_fix text,
  at_ms integer not null default 0 check (at_ms >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.issue_evidence (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  asset_id uuid references public.session_assets(id) on delete cascade,
  segment_id uuid references public.transcript_segments(id) on delete cascade,
  offset_ms integer not null default 0 check (offset_ms >= 0),
  note text,
  created_at timestamptz not null default now(),
  check (asset_id is not null or segment_id is not null)
);

-- ---------------------------------------------------------------------------
-- Analysis Jobs & Steps
-- ---------------------------------------------------------------------------

create table public.analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  status public.step_status not null default 'pending',
  progress_pct integer not null default 0 check (progress_pct >= 0 and progress_pct <= 100),
  last_error text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.job_steps (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.analysis_jobs(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  step_name text not null
    check (step_name in ('transcribe', 'frames', 'shots', 'correlate', 'dedupe', 'report', 'finalize')),
  step_order integer not null check (step_order >= 0),
  status public.step_status not null default 'pending',
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts > 0),
  cursor jsonb not null default '{}'::jsonb,
  locked_at timestamptz,
  last_error text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, step_name)
);

-- ---------------------------------------------------------------------------
-- Observability, Rate Limiting & AI Cache
-- ---------------------------------------------------------------------------

create table public.ai_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete set null,
  session_id uuid references public.sessions(id) on delete set null,
  task text not null,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  latency_ms integer not null default 0 check (latency_ms >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  status text not null check (status in ('ok', 'error', 'cached')),
  attempt integer not null default 1 check (attempt >= 1),
  error_code text,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text primary key,
  count integer not null default 0 check (count >= 0),
  window_start timestamptz not null default now()
);

create table public.ai_cache (
  cache_key text primary key,
  task text not null,
  provider text not null,
  model text not null,
  response_json jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.api_logs (
  id uuid primary key default gen_random_uuid(),
  request_id text not null,
  org_id uuid references public.organizations(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  method text not null,
  path text not null,
  status_code integer not null,
  latency_ms integer not null default 0 check (latency_ms >= 0),
  created_at timestamptz not null default now()
);

create table public.error_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  session_id uuid references public.sessions(id) on delete set null,
  source text not null check (source in ('web', 'edge', 'desktop', 'extension')),
  message text not null,
  stack text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------------

create view public.ai_cost_daily as
select
  date_trunc('day', created_at)::date as day,
  org_id,
  provider,
  model,
  count(*)::bigint as calls,
  count(*) filter (where status = 'error')::bigint as error_count,
  sum(input_tokens)::bigint as total_input_tokens,
  sum(output_tokens)::bigint as total_output_tokens,
  coalesce(sum(cost_usd), 0)::numeric(12, 6) as total_cost_usd,
  round(avg(latency_ms))::integer as avg_latency_ms
from public.ai_logs
group by 1, 2, 3, 4;

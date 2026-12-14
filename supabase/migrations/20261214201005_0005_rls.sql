-- 0005_rls.sql
-- Helper functions and Row-Level Security policies for all public tables.

create or replace function public.is_org_member(org uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.memberships m
    where m.org_id = org
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_org_admin(org uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.memberships m
    where m.org_id = org
      and m.user_id = auth.uid()
      and m.role = 'admin'
  );
$$;

create or replace function public.can_access_session(p_session_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.sessions s
    where s.id = p_session_id
      and (s.user_id = auth.uid() or public.is_org_admin(s.org_id))
  );
$$;

-- ---------------------------------------------------------------------------
-- Enable RLS on ALL public tables
-- ---------------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.projects enable row level security;
alter table public.sessions enable row level security;
alter table public.session_assets enable row level security;
alter table public.transcript_segments enable row level security;
alter table public.findings enable row level security;
alter table public.reports enable row level security;
alter table public.issues enable row level security;
alter table public.issue_evidence enable row level security;
alter table public.analysis_jobs enable row level security;
alter table public.job_steps enable row level security;
alter table public.ai_logs enable row level security;
alter table public.audit_logs enable row level security;
alter table public.rate_limits enable row level security;
alter table public.ai_cache enable row level security;
alter table public.api_logs enable row level security;
alter table public.error_events enable row level security;

-- ---------------------------------------------------------------------------
-- Profiles: self-only
-- ---------------------------------------------------------------------------

create policy profiles_select_self on public.profiles
  for select to authenticated
  using (id = auth.uid());

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- Organizations, Memberships, Projects: readable by members, writable by admins
-- ---------------------------------------------------------------------------

create policy organizations_select_member on public.organizations
  for select to authenticated
  using (public.is_org_member(id));

create policy organizations_update_admin on public.organizations
  for update to authenticated
  using (public.is_org_admin(id))
  with check (public.is_org_admin(id));

create policy organizations_delete_admin on public.organizations
  for delete to authenticated
  using (public.is_org_admin(id));

create policy memberships_select_member on public.memberships
  for select to authenticated
  using (public.is_org_member(org_id));

create policy memberships_insert_admin on public.memberships
  for insert to authenticated
  with check (public.is_org_admin(org_id));

create policy memberships_update_admin on public.memberships
  for update to authenticated
  using (public.is_org_admin(org_id))
  with check (public.is_org_admin(org_id));

create policy memberships_delete_admin on public.memberships
  for delete to authenticated
  using (public.is_org_admin(org_id));

create policy projects_select_member on public.projects
  for select to authenticated
  using (public.is_org_member(org_id));

create policy projects_insert_admin on public.projects
  for insert to authenticated
  with check (public.is_org_admin(org_id));

create policy projects_update_admin on public.projects
  for update to authenticated
  using (public.is_org_admin(org_id))
  with check (public.is_org_admin(org_id));

create policy projects_delete_admin on public.projects
  for delete to authenticated
  using (public.is_org_admin(org_id));

-- ---------------------------------------------------------------------------
-- Sessions: owner or org admin; insert only for self inside member org
-- ---------------------------------------------------------------------------

create policy sessions_select_owner_or_admin on public.sessions
  for select to authenticated
  using (user_id = auth.uid() or public.is_org_admin(org_id));

create policy sessions_insert_self_in_org on public.sessions
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_org_member(org_id));

create policy sessions_update_owner_or_admin on public.sessions
  for update to authenticated
  using (user_id = auth.uid() or public.is_org_admin(org_id))
  with check (user_id = auth.uid() or public.is_org_admin(org_id));

create policy sessions_delete_owner_or_admin on public.sessions
  for delete to authenticated
  using (user_id = auth.uid() or public.is_org_admin(org_id));

-- ---------------------------------------------------------------------------
-- Session child tables: readable if parent session is visible
-- Writes by service_role except owner may insert session_assets and members may update issues
-- ---------------------------------------------------------------------------

create policy session_assets_select_via_session on public.session_assets
  for select to authenticated
  using (public.can_access_session(session_id));

create policy session_assets_insert_owner on public.session_assets
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and s.org_id = session_assets.org_id
        and s.user_id = auth.uid()
    )
  );

create policy transcript_segments_select_via_session on public.transcript_segments
  for select to authenticated
  using (public.can_access_session(session_id));

create policy findings_select_via_session on public.findings
  for select to authenticated
  using (public.can_access_session(session_id));

create policy reports_select_via_session on public.reports
  for select to authenticated
  using (public.can_access_session(session_id));

create policy issues_select_via_session on public.issues
  for select to authenticated
  using (public.can_access_session(session_id));

create policy issues_update_member on public.issues
  for update to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));

create policy issue_evidence_select_via_issue on public.issue_evidence
  for select to authenticated
  using (
    exists (
      select 1
      from public.issues i
      where i.id = issue_id
        and public.can_access_session(i.session_id)
    )
  );

create policy analysis_jobs_select_via_session on public.analysis_jobs
  for select to authenticated
  using (public.can_access_session(session_id));

create policy job_steps_select_via_session on public.job_steps
  for select to authenticated
  using (public.can_access_session(session_id));

-- ---------------------------------------------------------------------------
-- Logs: admin select only; rate_limits and ai_cache have no client policies
-- ---------------------------------------------------------------------------

create policy ai_logs_select_admin on public.ai_logs
  for select to authenticated
  using (org_id is not null and public.is_org_admin(org_id));

create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated
  using (public.is_org_admin(org_id));

create policy api_logs_select_admin on public.api_logs
  for select to authenticated
  using (org_id is not null and public.is_org_admin(org_id));

create policy error_events_select_admin on public.error_events
  for select to authenticated
  using (org_id is not null and public.is_org_admin(org_id));

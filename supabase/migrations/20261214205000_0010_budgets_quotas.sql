-- 0010_budgets_quotas.sql
-- Cost, analysis mode, storage quota, and media retention controls.

alter table public.organizations
  add column if not exists analysis_mode text not null default 'standard'
    check (analysis_mode in ('quick', 'standard', 'deep')),
  add column if not exists max_concurrent_jobs integer not null default 2
    check (max_concurrent_jobs > 0),
  add column if not exists storage_quota_mb integer not null default 1024
    check (storage_quota_mb > 0),
  add column if not exists delete_media_after_report boolean not null default false;

alter table public.sessions
  add column if not exists analysis_mode text not null default 'standard'
    check (analysis_mode in ('quick', 'standard', 'deep'));

create or replace function public.get_org_storage_bytes(p_org_id uuid)
returns bigint
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(sum(size_bytes), 0)::bigint
  from public.session_assets
  where org_id = p_org_id;
$$;

grant execute on function public.get_org_storage_bytes(uuid) to authenticated, service_role;

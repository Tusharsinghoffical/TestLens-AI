-- 0008_dashboard_rpc.sql
-- Single RPC for dashboard counters (runs as security invoker so RLS applies).

create or replace function public.get_dashboard_stats(p_org_id uuid)
returns table (
  sessions_count bigint,
  open_issues_count bigint,
  total_duration_sec bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    (select count(*)::bigint from public.sessions s where s.org_id = p_org_id) as sessions_count,
    (
      select count(*)::bigint
      from public.issues i
      where i.org_id = p_org_id
        and i.status in ('open', 'confirmed')
    ) as open_issues_count,
    (
      select coalesce(sum(s.duration_sec), 0)::bigint
      from public.sessions s
      where s.org_id = p_org_id
    ) as total_duration_sec;
$$;

grant execute on function public.get_dashboard_stats(uuid) to authenticated;

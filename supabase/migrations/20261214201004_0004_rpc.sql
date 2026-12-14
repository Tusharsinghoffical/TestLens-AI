-- 0004_rpc.sql
-- Service-role-only RPCs for rate limiting and worker job-step claiming.

create or replace function public.check_rate_limit(
  _key text,
  _max integer,
  _window_sec integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if _max <= 0 or _window_sec <= 0 then
    raise exception '_max and _window_sec must be positive integers';
  end if;

  insert into public.rate_limits (key, count, window_start)
  values (_key, 1, now())
  on conflict (key) do update
    set count = case
          when public.rate_limits.window_start + make_interval(secs => _window_sec) <= now()
            then 1
          else public.rate_limits.count + 1
        end,
        window_start = case
          when public.rate_limits.window_start + make_interval(secs => _window_sec) <= now()
            then now()
          else public.rate_limits.window_start
        end
  returning count into v_count;

  return v_count <= _max;
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Claim next runnable job_step atomically using FOR UPDATE SKIP LOCKED
-- ---------------------------------------------------------------------------

create or replace function public.claim_next_step()
returns setof public.job_steps
language plpgsql
security definer
set search_path = public
as $$
declare
  v_step_id uuid;
begin
  select s.id
    into v_step_id
  from public.job_steps s
  join public.analysis_jobs j on j.id = s.job_id
  where s.status = 'pending'
    and j.status in ('pending', 'running')
    and not exists (
      select 1
      from public.job_steps prev
      where prev.job_id = s.job_id
        and prev.step_order < s.step_order
        and prev.status <> 'done'
    )
  order by s.step_order asc, s.created_at asc
  for update of s skip locked
  limit 1;

  if v_step_id is null then
    return;
  end if;

  return query
  update public.job_steps
     set status = 'running',
         locked_at = now(),
         started_at = coalesce(started_at, now()),
         attempts = attempts + 1
   where id = v_step_id
  returning *;
end;
$$;

revoke all on function public.claim_next_step() from public, anon, authenticated;
grant execute on function public.claim_next_step() to service_role;

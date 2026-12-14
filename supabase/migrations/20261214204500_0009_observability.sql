-- 0009_observability.sql
-- Additional pg_cron monitoring jobs and provider p95/error-rate view.

-- Mark sessions stuck in 'processing' > 60 minutes as 'failed'
select cron.schedule(
  'testlens-fail-stuck-sessions',
  '*/15 * * * *',
  $$
    update public.sessions
       set status = 'failed'::public.session_status
     where status = 'processing'::public.session_status
       and updated_at < now() - interval '60 minutes';
  $$
);

-- Purge api_logs older than 30 days
select cron.schedule(
  'testlens-purge-api-logs',
  '30 3 * * *',
  $$delete from public.api_logs where created_at < now() - interval '30 days';$$
);

-- View for p95 latency and error rate per AI provider
create or replace view public.ai_provider_metrics as
select
  provider,
  count(*)::bigint as total_calls,
  count(*) filter (where status = 'error')::bigint as error_calls,
  case
    when count(*) > 0
      then round((count(*) filter (where status = 'error'))::numeric / count(*)::numeric, 4)
    else 0::numeric
  end as error_rate,
  coalesce(
    round(percentile_cont(0.95) within group (order by latency_ms))::integer,
    0
  ) as p95_latency_ms
from public.ai_logs
group by provider;

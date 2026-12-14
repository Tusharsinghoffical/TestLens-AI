-- 0011_notifications.sql
-- In-app notifications table, user notification preferences, RLS, and job-status trigger.

alter table public.profiles
  add column if not exists notification_preferences jsonb not null default '{
    "report_ready": true,
    "analysis_failed": true,
    "budget_warning": true,
    "email_enabled": true
  }'::jsonb;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('report_ready', 'analysis_failed', 'budget_warning', 'upload_done')),
  title text not null,
  body text not null,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.notify_on_job_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_title text;
begin
  if new.status not in ('done', 'failed') or new.status = old.status then
    return new;
  end if;

  select s.user_id, s.title
    into v_user_id, v_title
  from public.sessions s
  where s.id = new.session_id;

  if v_user_id is null then
    return new;
  end if;

  if new.status = 'done' then
    insert into public.notifications (user_id, type, title, body, link)
    values (
      v_user_id,
      'report_ready',
      'Report Ready',
      'AI analysis completed for "' || coalesce(v_title, 'Session') || '".',
      '/sessions/' || new.session_id::text
    );
  else
    insert into public.notifications (user_id, type, title, body, link)
    values (
      v_user_id,
      'analysis_failed',
      'Analysis Failed',
      coalesce(new.last_error, 'AI analysis failed for "' || coalesce(v_title, 'Session') || '".'),
      '/sessions/' || new.session_id::text
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_notify_on_job_status on public.analysis_jobs;
create trigger trg_notify_on_job_status
  after update of status on public.analysis_jobs
  for each row execute function public.notify_on_job_status();

-- 0003_triggers.sql
-- Triggers for updated_at timestamps, new-user onboarding, and last-admin protection.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_organizations_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

create trigger trg_sessions_updated_at
  before update on public.sessions
  for each row execute function public.set_updated_at();

create trigger trg_reports_updated_at
  before update on public.reports
  for each row execute function public.set_updated_at();

create trigger trg_issues_updated_at
  before update on public.issues
  for each row execute function public.set_updated_at();

create trigger trg_analysis_jobs_updated_at
  before update on public.analysis_jobs
  for each row execute function public.set_updated_at();

create trigger trg_job_steps_updated_at
  before update on public.job_steps
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Handle new auth.users signup: create profile + personal org + admin membership
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Personal'
  );

  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), '')
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(excluded.full_name, public.profiles.full_name),
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url);

  insert into public.organizations (name, slug)
  values (
    v_display_name || ' Workspace',
    'org-' || replace(new.id::text, '-', '')
  )
  returning id into v_org_id;

  insert into public.memberships (org_id, user_id, role)
  values (v_org_id, new.id, 'admin');

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Prevent removing or demoting the last admin of an organization
-- ---------------------------------------------------------------------------

create or replace function public.prevent_last_admin_removal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_remaining_admins integer;
begin
  if old.role <> 'admin' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' and new.role = 'admin' then
    return new;
  end if;

  -- Allow cascade deletion when the parent organization itself is being deleted.
  if not exists (select 1 from public.organizations where id = old.org_id) then
    return old;
  end if;

  select count(*)::integer
    into v_remaining_admins
  from public.memberships
  where org_id = old.org_id
    and role = 'admin'
    and id <> old.id;

  if v_remaining_admins = 0 then
    raise exception 'Cannot remove or demote the last admin of an organization'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger trg_prevent_last_admin_removal
  before delete or update of role on public.memberships
  for each row execute function public.prevent_last_admin_removal();

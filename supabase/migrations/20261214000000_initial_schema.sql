create extension if not exists pgcrypto with schema extensions;

create type public.workspace_role as enum ('owner', 'admin', 'editor', 'viewer');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.workspace_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  description text not null default '',
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.test_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  prompt text not null check (char_length(prompt) between 8 and 8000),
  generated_content text not null,
  status text not null default 'draft' check (status in ('draft', 'review', 'approved', 'archived')),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ai_interactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete set null,
  user_id uuid not null references auth.users (id) on delete cascade,
  request_text text not null,
  response_text text,
  provider text not null check (provider in ('gemini', 'groq', 'local', 'unavailable')),
  model text,
  status text not null check (status in ('succeeded', 'failed')),
  latency_ms integer not null check (latency_ms >= 0),
  created_at timestamptz not null default now()
);

create table public.request_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (user_id, bucket)
);

create index workspace_members_user_idx on public.workspace_members (user_id, workspace_id);
create index projects_workspace_updated_idx on public.projects (workspace_id, updated_at desc);
create index test_plans_workspace_created_idx on public.test_plans (workspace_id, created_at desc);
create index test_plans_project_created_idx on public.test_plans (project_id, created_at desc);
create index ai_interactions_user_created_idx on public.ai_interactions (user_id, created_at desc);
create index ai_interactions_workspace_created_idx on public.ai_interactions (workspace_id, created_at desc);

create or replace function public.is_workspace_member(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = target_workspace and user_id = (select auth.uid())
  );
$$;

create or replace function public.can_edit_workspace(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = target_workspace
      and user_id = (select auth.uid())
      and role in ('owner', 'admin', 'editor')
  );
$$;

create or replace function public.can_manage_workspace(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = target_workspace
      and user_id = (select auth.uid())
      and role in ('owner', 'admin')
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_workspace_id uuid;
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)));

  insert into public.workspaces (name, created_by)
  values ('My workspace', new.id)
  returning id into new_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (new_workspace_id, new.id, 'owner');

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.consume_api_rate_limit()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  current_window timestamptz;
  current_count integer;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  current_window := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / 60) * 60
  );

  insert into public.request_limits (user_id, bucket, window_started_at, request_count)
  values (current_user_id, 'ai', current_window, 1)
  on conflict (user_id, bucket) do update
  set window_started_at = excluded.window_started_at,
      request_count = case
        when public.request_limits.window_started_at < excluded.window_started_at then 1
        else public.request_limits.request_count + 1
      end
  returning request_count into current_count;

  return current_count <= 15;
end;
$$;

create or replace function public.save_generated_test_plan(
  p_workspace_id uuid,
  p_project_id uuid,
  p_title text,
  p_prompt text,
  p_generated_content text,
  p_provider text,
  p_model text,
  p_latency_ms integer
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_plan_id uuid;
begin
  insert into public.test_plans (
    workspace_id, project_id, title, prompt, generated_content, created_by
  ) values (
    p_workspace_id, p_project_id, p_title, p_prompt, p_generated_content, auth.uid()
  )
  returning id into new_plan_id;

  insert into public.ai_interactions (
    workspace_id, user_id, request_text, response_text, provider, model, status, latency_ms
  ) values (
    p_workspace_id, auth.uid(), p_prompt, p_generated_content, p_provider, p_model, 'succeeded', p_latency_ms
  );

  return new_plan_id;
end;
$$;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.projects enable row level security;
alter table public.test_plans enable row level security;
alter table public.ai_interactions enable row level security;
alter table public.request_limits enable row level security;

create policy "Profiles are visible to their owner"
  on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "Profiles are editable by their owner"
  on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Workspace members can read their workspaces"
  on public.workspaces for select to authenticated using (public.is_workspace_member(id));
create policy "Workspace owners can update their workspaces"
  on public.workspaces for update to authenticated
  using (public.can_manage_workspace(id))
  with check (public.can_manage_workspace(id));

create policy "Members can view workspace membership"
  on public.workspace_members for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "Owners and admins can manage workspace membership"
  on public.workspace_members for all to authenticated
  using (public.can_manage_workspace(workspace_id))
  with check (public.can_manage_workspace(workspace_id));

create policy "Members can read projects"
  on public.projects for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "Editors can manage projects"
  on public.projects for all to authenticated
  using (public.can_edit_workspace(workspace_id))
  with check (public.can_edit_workspace(workspace_id));

create policy "Members can read test plans"
  on public.test_plans for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "Editors can manage test plans"
  on public.test_plans for all to authenticated
  using (public.can_edit_workspace(workspace_id))
  with check (
    public.can_edit_workspace(workspace_id)
    and (
      project_id is null
      or exists (
        select 1
        from public.projects as selected_project
        where selected_project.id = test_plans.project_id
          and selected_project.workspace_id = test_plans.workspace_id
      )
    )
  );

create policy "Members can read their workspace AI interactions"
  on public.ai_interactions for select to authenticated
  using (
    user_id = (select auth.uid())
    and (workspace_id is null or public.is_workspace_member(workspace_id))
  );
create policy "Users can log their own AI interactions"
  on public.ai_interactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (workspace_id is null or public.is_workspace_member(workspace_id))
  );

revoke all on public.request_limits from anon, authenticated;
revoke all on function public.consume_api_rate_limit() from public, anon;
revoke all on function public.save_generated_test_plan(uuid, uuid, text, text, text, text, text, integer) from public, anon;
revoke all on function public.is_workspace_member(uuid) from public, anon;
revoke all on function public.can_edit_workspace(uuid) from public, anon;
revoke all on function public.can_manage_workspace(uuid) from public, anon;
grant execute on function public.consume_api_rate_limit() to authenticated;
grant execute on function public.save_generated_test_plan(uuid, uuid, text, text, text, text, text, integer) to authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.can_edit_workspace(uuid) to authenticated;
grant execute on function public.can_manage_workspace(uuid) to authenticated;
grant select, update on public.profiles to authenticated;
grant select, update on public.workspaces to authenticated;
grant select, insert, update, delete on public.workspace_members to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.test_plans to authenticated;
grant select, insert on public.ai_interactions to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('workspace-files', 'workspace-files', false, 10485760)
on conflict (id) do nothing;

create policy "Workspace members can read private files"
  on storage.objects for select to authenticated using (
    bucket_id = 'workspace-files'
    and public.is_workspace_member((storage.foldername(name))[1]::uuid)
  );
create policy "Workspace editors can upload private files"
  on storage.objects for insert to authenticated with check (
    bucket_id = 'workspace-files'
    and public.can_edit_workspace((storage.foldername(name))[1]::uuid)
  );
create policy "Workspace editors can update private files"
  on storage.objects for update to authenticated
  using (bucket_id = 'workspace-files' and public.can_edit_workspace((storage.foldername(name))[1]::uuid))
  with check (bucket_id = 'workspace-files' and public.can_edit_workspace((storage.foldername(name))[1]::uuid));
create policy "Workspace editors can delete private files"
  on storage.objects for delete to authenticated using (
    bucket_id = 'workspace-files'
    and public.can_edit_workspace((storage.foldername(name))[1]::uuid)
  );

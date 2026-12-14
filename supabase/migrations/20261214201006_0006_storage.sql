-- 0006_storage.sql
-- Private storage buckets and path-scoped RLS policies: {org_id}/{session_id}/{kind}/{file}

insert into storage.buckets (id, name, public, file_size_limit)
values
  ('recordings', 'recordings', false, 52428800),   -- 50 MB
  ('screenshots', 'screenshots', false, 10485760), -- 10 MB
  ('reports', 'reports', false, 20971520)          -- 20 MB
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit;

create or replace function public.can_access_storage_object(
  p_name text,
  p_require_owner boolean default false
)
returns boolean
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_parts text[];
  v_org_id uuid;
  v_session_id uuid;
  v_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  v_parts := string_to_array(p_name, '/');
  if coalesce(array_length(v_parts, 1), 0) < 4 then
    return false;
  end if;

  if not (v_parts[1] ~ v_uuid_re and v_parts[2] ~ v_uuid_re) then
    return false;
  end if;

  if char_length(trim(v_parts[3])) = 0 or char_length(trim(v_parts[4])) = 0 then
    return false;
  end if;

  v_org_id := v_parts[1]::uuid;
  v_session_id := v_parts[2]::uuid;

  return exists (
    select 1
    from public.sessions s
    where s.id = v_session_id
      and s.org_id = v_org_id
      and (
        s.user_id = auth.uid()
        or (not p_require_owner and public.is_org_admin(s.org_id))
      )
  );
end;
$$;

create policy storage_objects_insert_own_session on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('recordings', 'screenshots', 'reports')
    and public.can_access_storage_object(name, true)
  );

create policy storage_objects_select_owner_or_admin on storage.objects
  for select to authenticated
  using (
    bucket_id in ('recordings', 'screenshots', 'reports')
    and public.can_access_storage_object(name, false)
  );

create policy storage_objects_delete_owner_or_admin on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('recordings', 'screenshots', 'reports')
    and public.can_access_storage_object(name, false)
  );

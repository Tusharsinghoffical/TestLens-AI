-- pgTAP tests for RLS policies, storage path spoofing, and last-admin protection.
begin;

select plan(12);

-- 1. Every public table must have RLS enabled
select is_empty(
  $$
    select tablename
    from pg_tables
    where schemaname = 'public'
      and not rowsecurity
  $$,
  'All public tables have RLS enabled'
);

-- Setup test users, org, memberships, and sessions as superuser/postgres
do $$
declare
  v_org_id     uuid := '11111111-1111-1111-1111-111111111111';
  v_admin_id   uuid := '11111111-1111-1111-1111-111111111101';
  v_tester1_id uuid := '11111111-1111-1111-1111-111111111102';
  v_tester2_id uuid := '11111111-1111-1111-1111-111111111103';
  v_outsider   uuid := '11111111-1111-1111-1111-111111111104';
  v_sess1_id   uuid := '22222222-2222-2222-2222-222222222201';
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
  values
    (v_admin_id,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-admin@test.local',   'x', now(), now(), now()),
    (v_tester1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-t1@test.local',      'x', now(), now(), now()),
    (v_tester2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-t2@test.local',      'x', now(), now(), now()),
    (v_outsider,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-out@test.local',     'x', now(), now(), now())
  on conflict (id) do nothing;

  insert into public.organizations (id, name, slug)
  values (v_org_id, 'RLS Test Org', 'rls-test-org')
  on conflict (id) do nothing;

  insert into public.memberships (org_id, user_id, role)
  values
    (v_org_id, v_admin_id, 'admin'),
    (v_org_id, v_tester1_id, 'tester'),
    (v_org_id, v_tester2_id, 'tester')
  on conflict (org_id, user_id) do nothing;

  insert into public.sessions (id, org_id, user_id, title, meeting_url, platform, consent_confirmed)
  values (v_sess1_id, v_org_id, v_tester1_id, 'Tester 1 Session', 'https://meet.google.com/abc-defg-hij', 'google_meet', true)
  on conflict (id) do nothing;
end;
$$;

-- 2. Last admin cannot be removed
select throws_ok(
  $$
    delete from public.memberships
    where org_id = '11111111-1111-1111-1111-111111111111'
      and user_id = '11111111-1111-1111-1111-111111111101'
  $$,
  'Cannot remove or demote the last admin of an organization',
  'Last admin cannot be removed'
);

-- 3. Last admin cannot be demoted
select throws_ok(
  $$
    update public.memberships
    set role = 'tester'
    where org_id = '11111111-1111-1111-1111-111111111111'
      and user_id = '11111111-1111-1111-1111-111111111101'
  $$,
  'Cannot remove or demote the last admin of an organization',
  'Last admin cannot be demoted'
);

-- Switch to tester2
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}', true);

-- 4. Tester cannot read other tester's sessions
select is_empty(
  $$
    select id from public.sessions
    where id = '22222222-2222-2222-2222-222222222201'
  $$,
  'Tester cannot read another tester session'
);

-- 5. Tester cannot insert session for another user
select throws_ok(
  $$
    insert into public.sessions (org_id, user_id, title, meeting_url, platform, consent_confirmed)
    values (
      '11111111-1111-1111-1111-111111111111',
      '11111111-1111-1111-1111-111111111102',
      'Spoofed Session',
      'https://meet.google.com/abc-defg-hij',
      'google_meet',
      true
    )
  $$,
  '42501',
  null,
  'Cannot insert session for another user'
);

-- 6. Storage path spoofing into tester1's session folder is rejected for tester2
select throws_ok(
  $$
    insert into storage.objects (bucket_id, name, owner)
    values (
      'screenshots',
      '11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222201/screenshot/spoof.png',
      '11111111-1111-1111-1111-111111111103'
    )
  $$,
  '42501',
  null,
  'Storage path spoofing is rejected'
);

-- Switch to admin
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}', true);

-- 7. Admin can read tester1's session
select results_eq(
  $$
    select id from public.sessions
    where id = '22222222-2222-2222-2222-222222222201'
  $$,
  array['22222222-2222-2222-2222-222222222201'::uuid],
  'Org admin can read tester session'
);

-- Switch to outsider (non-member)
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}', true);

-- 8. Non-member cannot read org rows
select is_empty(
  $$
    select id from public.organizations
    where id = '11111111-1111-1111-1111-111111111111'
  $$,
  'Non-member cannot read organization rows'
);

-- 9. Non-member cannot read org sessions
select is_empty(
  $$
    select id from public.sessions
    where org_id = '11111111-1111-1111-1111-111111111111'
  $$,
  'Non-member cannot read organization sessions'
);

-- 10. authenticated role cannot execute check_rate_limit RPC
select throws_ok(
  $$ select public.check_rate_limit('pgtap:test', 2, 60) $$,
  '42501',
  null,
  'authenticated role cannot invoke check_rate_limit RPC'
);

-- Switch to service_role for rate-limit RPC verification
reset role;
set local role service_role;

-- 11. check_rate_limit allows requests up to max
select is(
  public.check_rate_limit('pgtap:rate-key', 1, 60),
  true,
  'check_rate_limit allows first request within limit'
);

-- 12. check_rate_limit blocks requests over max
select is(
  public.check_rate_limit('pgtap:rate-key', 1, 60),
  false,
  'check_rate_limit blocks request exceeding max'
);

select * from finish();
rollback;

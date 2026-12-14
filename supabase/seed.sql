-- seed.sql
-- Local development seed: 1 demo org, 1 admin user, 1 tester user, 1 demo project.

do $$
declare
  v_demo_org_id uuid := '00000000-0000-0000-0000-000000000001';
  v_admin_id    uuid := '00000000-0000-0000-0000-000000000101';
  v_tester_id   uuid := '00000000-0000-0000-0000-000000000102';
  v_project_id  uuid := '00000000-0000-0000-0000-000000000201';
begin
  -- Demo auth users (triggers handle_new_user to create profiles + personal orgs)
  insert into auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  )
  values
    (
      v_admin_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'admin@testlens.local',
      extensions.crypt('AdminPass123!', extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Demo Admin"}'::jsonb,
      now(),
      now()
    ),
    (
      v_tester_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'tester@testlens.local',
      extensions.crypt('TesterPass123!', extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Demo Tester"}'::jsonb,
      now(),
      now()
    )
  on conflict (id) do nothing;

  -- Demo organization
  insert into public.organizations (id, name, slug)
  values (v_demo_org_id, 'TestLens Demo Org', 'demo-org')
  on conflict (id) do nothing;

  -- Memberships in Demo Org
  insert into public.memberships (org_id, user_id, role)
  values
    (v_demo_org_id, v_admin_id, 'admin'),
    (v_demo_org_id, v_tester_id, 'tester')
  on conflict (org_id, user_id) do nothing;

  -- Demo project
  insert into public.projects (id, org_id, name, description, created_by)
  values (
    v_project_id,
    v_demo_org_id,
    'Demo Web App',
    'Default project for local QA testing sessions',
    v_admin_id
  )
  on conflict (id) do nothing;

  -- Completed deterministic demo session for UI & E2E tests
  insert into public.sessions (
    id, org_id, project_id, user_id, title, meeting_url, platform, status,
    consent_confirmed, started_at, ended_at
  )
  values (
    '00000000-0000-0000-0000-000000000301',
    v_demo_org_id,
    v_project_id,
    v_tester_id,
    'Checkout Payment Regression QA',
    'https://meet.google.com/abc-defg-hij',
    'google_meet',
    'completed',
    true,
    now() - interval '10 minutes',
    now() - interval '5 minutes'
  )
  on conflict (id) do nothing;

  insert into public.session_assets (
    id, session_id, org_id, kind, storage_path, mime_type, size_bytes, offset_ms, duration_ms, label
  )
  values
    (
      '00000000-0000-0000-0000-000000000401',
      '00000000-0000-0000-0000-000000000301',
      v_demo_org_id,
      'video',
      '00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000301/video/recording.webm',
      'video/webm',
      1048576,
      0,
      300000,
      'Full meeting recording'
    ),
    (
      '00000000-0000-0000-0000-000000000402',
      '00000000-0000-0000-0000-000000000301',
      v_demo_org_id,
      'screenshot',
      '00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000301/screenshot/shot-001.png',
      'image/png',
      24576,
      65000,
      null,
      'Pay Now button unresponsive'
    )
  on conflict (id) do nothing;

  insert into public.transcript_segments (
    id, session_id, org_id, asset_id, speaker, start_ms, end_ms, text, confidence
  )
  values (
    '00000000-0000-0000-0000-000000000501',
    '00000000-0000-0000-0000-000000000301',
    v_demo_org_id,
    '00000000-0000-0000-0000-000000000401',
    'Tester',
    62000,
    68000,
    'When I click Pay Now with two items in the cart, nothing happens and no spinner appears.',
    0.95
  )
  on conflict (id) do nothing;

  insert into public.findings (
    id, session_id, org_id, source, category, title, description, severity, confidence, at_ms, evidence_refs
  )
  values (
    '00000000-0000-0000-0000-000000000601',
    '00000000-0000-0000-0000-000000000301',
    v_demo_org_id,
    'correlation',
    'functional',
    'Pay Now button unresponsive on multi-item cart',
    'Clicking Pay Now at 00:01:05 triggers no network request or loading indicator.',
    'high',
    0.92,
    65000,
    '["[A:00000000-0000-0000-0000-000000000402]", "[S:00000000-0000-0000-0000-000000000501]"]'::jsonb
  )
  on conflict (id) do nothing;

  insert into public.reports (
    id, session_id, org_id, summary, technical_analysis, recommendations, markdown
  )
  values (
    '00000000-0000-0000-0000-000000000701',
    '00000000-0000-0000-0000-000000000301',
    v_demo_org_id,
    'One high-severity checkout regression detected when submitting a multi-item cart.',
    'The Pay Now button fails to dispatch a checkout mutation when cart item count > 1.',
    'Attach form onSubmit handler and add loading state feedback on Pay Now.',
    E'## Issue Summary\n- **High**: Pay Now button unresponsive on multi-item cart (`00:01:05`)\n'
  )
  on conflict (id) do nothing;

  insert into public.issues (
    id, session_id, report_id, org_id, title, description, severity, confidence, status,
    steps_to_reproduce, suggested_fix, at_ms
  )
  values (
    '00000000-0000-0000-0000-000000000801',
    '00000000-0000-0000-0000-000000000301',
    '00000000-0000-0000-0000-000000000701',
    v_demo_org_id,
    'Pay Now button unresponsive on multi-item cart',
    'Clicking Pay Now at 00:01:05 triggers no network request or loading indicator.',
    'high',
    0.92,
    'open',
    '["Add 2 items to cart", "Open checkout", "Click Pay Now"]'::jsonb,
    'Ensure checkout form handler fires for multi-item carts and renders a loading state.',
    65000
  )
  on conflict (id) do nothing;

  insert into public.issue_evidence (
    id, issue_id, org_id, asset_id, segment_id, offset_ms, note
  )
  values
    (
      '00000000-0000-0000-0000-000000000901',
      '00000000-0000-0000-0000-000000000801',
      v_demo_org_id,
      '00000000-0000-0000-0000-000000000402',
      null,
      65000,
      'Screenshot at 00:01:05'
    ),
    (
      '00000000-0000-0000-0000-000000000902',
      '00000000-0000-0000-0000-000000000801',
      v_demo_org_id,
      null,
      '00000000-0000-0000-0000-000000000501',
      62000,
      'Tester narration'
    )
  on conflict (id) do nothing;
end;
$$;

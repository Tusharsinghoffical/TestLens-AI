import { handleCors, jsonErr, jsonOk } from '../_shared/cors.ts';
import { createServiceClient } from '../_shared/supabase.ts';

const STEPS_IN_ORDER = [
  'transcribe',
  'frames',
  'shots',
  'correlate',
  'dedupe',
  'report',
  'finalize',
] as const;

const DEFAULT_MAX_CONCURRENT_JOBS = 2;

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  if (req.method !== 'POST') {
    return jsonErr('METHOD_NOT_ALLOWED', 'Only POST is supported', 405);
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonErr('UNAUTHORIZED', 'Missing Bearer token', 401);
  }
  const jwt = authHeader.slice(7).trim();

  let body: { sessionId?: string };
  try {
    body = (await req.json()) as { sessionId?: string };
  } catch {
    return jsonErr('BAD_REQUEST', 'Invalid JSON body', 400);
  }

  const sessionId = body.sessionId;
  if (!sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
    return jsonErr('VALIDATION_ERROR', 'Valid sessionId UUID is required', 422);
  }

  const supabase = createServiceClient();

  // Verify JWT
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser(jwt);
  if (authErr || !user) {
    return jsonErr('UNAUTHORIZED', 'Invalid or expired JWT', 401);
  }

  // Verify session exists and caller owns it
  const { data: session, error: sessErr } = await supabase
    .from('sessions')
    .select('id, org_id, user_id, status')
    .eq('id', sessionId)
    .maybeSingle();

  if (sessErr || !session) {
    return jsonErr('NOT_FOUND', 'Session not found', 404);
  }

  if (session.user_id !== user.id) {
    return jsonErr('FORBIDDEN', 'Only the session owner can start analysis', 403);
  }

  // Idempotent: return existing active job
  const { data: existingJob } = await supabase
    .from('analysis_jobs')
    .select('*')
    .eq('session_id', sessionId)
    .in('status', ['pending', 'running'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingJob) {
    return jsonOk({ job: existingJob, created: false });
  }

  // Enforce per-org budget & concurrent job limit
  const { data: org } = await supabase
    .from('organizations')
    .select('monthly_ai_budget_usd, max_concurrent_jobs')
    .eq('id', session.org_id)
    .single();

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { data: costRows } = await supabase
    .from('ai_cost_daily')
    .select('total_cost_usd')
    .eq('org_id', session.org_id)
    .gte('day', monthStart.toISOString().slice(0, 10));

  const monthlySpent = (costRows ?? []).reduce(
    (sum: number, r: { total_cost_usd: number }) => sum + Number(r.total_cost_usd),
    0,
  );
  const budgetUsd = Number(org?.monthly_ai_budget_usd ?? 25);
  if (budgetUsd <= 0 ? monthlySpent > 0 : monthlySpent >= budgetUsd) {
    return jsonErr('BUDGET_EXCEEDED', 'Monthly AI budget exceeded for this organization', 402);
  }

  const maxConcurrent = Number(org?.max_concurrent_jobs ?? DEFAULT_MAX_CONCURRENT_JOBS);
  const { count: activeCount } = await supabase
    .from('analysis_jobs')
    .select('id', { count: 'exact', head: true })
    .eq('org_id', session.org_id)
    .in('status', ['pending', 'running']);

  if ((activeCount ?? 0) >= maxConcurrent) {
    return jsonErr(
      'RATE_LIMITED',
      `Organization concurrent analysis limit (${maxConcurrent}) reached`,
      429,
    );
  }

  const { data: job, error: jobErr } = await supabase
    .from('analysis_jobs')
    .insert({
      session_id: session.id,
      org_id: session.org_id,
      status: 'pending',
      progress_pct: 0,
    })
    .select('*')
    .single();

  if (jobErr || !job) {
    return jsonErr('INTERNAL_ERROR', 'Failed to create analysis job', 500);
  }

  const stepRows = STEPS_IN_ORDER.map((stepName, index) => ({
    job_id: job.id,
    session_id: session.id,
    org_id: session.org_id,
    step_name: stepName,
    step_order: index,
    status: 'pending',
  }));

  const { error: stepsErr } = await supabase.from('job_steps').insert(stepRows);
  if (stepsErr) {
    return jsonErr('INTERNAL_ERROR', 'Failed to create job steps', 500);
  }

  await supabase.from('sessions').update({ status: 'processing' }).eq('id', session.id);

  return jsonOk({ job, created: true }, 201);
});

import { constantTimeEqual } from '../_shared/auth.ts';
import { handleCors, jsonErr, jsonOk } from '../_shared/cors.ts';
import { run } from '../_shared/ai-gateway.js';
import { createGatewayStorageAdapter, createServiceClient } from '../_shared/supabase.ts';
import {
  executeStepHandler,
  type AssetRecord,
  type FindingRecord,
  type PipelineDeps,
  type SegmentRecord,
  type StepRow,
} from './handlers.ts';

const WORKER_BUDGET_MS = 100_000;
const TOTAL_STEPS = 7;

function createDeps(supabase: ReturnType<typeof createServiceClient>): PipelineDeps {
  const storageAdapter = createGatewayStorageAdapter(supabase);

  return {
    runAi: (input) => run(input, { storage: storageAdapter }),
    async downloadBytes(bucket, path) {
      const { data, error } = await supabase.storage.from(bucket).download(path);
      if (error || !data) {
        throw new Error(`Failed to download ${bucket}/${path}: ${error?.message ?? 'empty'}`);
      }
      return new Uint8Array(await data.arrayBuffer());
    },
    async getSession(sessionId) {
      const { data } = await supabase
        .from('sessions')
        .select('id, title, platform, duration_sec, analysis_mode')
        .eq('id', sessionId)
        .maybeSingle();
      return data;
    },
    async listAssets(sessionId, kind) {
      const { data } = await supabase
        .from('session_assets')
        .select('id, kind, storage_path, mime_type, offset_ms, label')
        .eq('session_id', sessionId)
        .eq('kind', kind)
        .order('offset_ms', { ascending: true });
      return (data ?? []) as AssetRecord[];
    },
    async listAllAssetIds(sessionId) {
      const { data } = await supabase
        .from('session_assets')
        .select('id')
        .eq('session_id', sessionId);
      return (data ?? []).map((r: { id: string }) => r.id);
    },
    async listSegments(sessionId, range) {
      let q = supabase
        .from('transcript_segments')
        .select('id, asset_id, start_ms, end_ms, text')
        .eq('session_id', sessionId)
        .order('start_ms', { ascending: true });
      if (range) {
        q = q.gte('end_ms', range.minMs).lte('start_ms', range.maxMs);
      }
      const { data } = await q;
      return (data ?? []) as SegmentRecord[];
    },
    async replaceSegmentsForAsset(sessionId, orgId, assetId, segments) {
      await supabase
        .from('transcript_segments')
        .delete()
        .eq('session_id', sessionId)
        .eq('asset_id', assetId);
      if (segments.length > 0) {
        await supabase.from('transcript_segments').insert(
          segments.map((s) => ({
            session_id: sessionId,
            org_id: orgId,
            asset_id: assetId,
            start_ms: s.start_ms,
            end_ms: s.end_ms,
            text: s.text,
          })),
        );
      }
    },
    async listFindings(sessionId, source) {
      let q = supabase
        .from('findings')
        .select(
          'id, source, category, title, description, severity, confidence, at_ms, evidence_refs',
        )
        .eq('session_id', sessionId)
        .order('at_ms', { ascending: true });
      if (source) {
        q = q.eq('source', source);
      }
      const { data } = await q;
      return (data ?? []) as FindingRecord[];
    },
    async insertFindings(sessionId, orgId, findings) {
      if (findings.length === 0) return;
      await supabase.from('findings').insert(
        findings.map((f) => ({
          session_id: sessionId,
          org_id: orgId,
          source: f.source,
          category: f.category,
          title: f.title,
          description: f.description,
          severity: f.severity,
          confidence: f.confidence,
          at_ms: f.at_ms,
          evidence_refs: f.evidence_refs,
        })),
      );
    },
    async replaceCorrelationFindings(sessionId, orgId, findings) {
      await supabase
        .from('findings')
        .delete()
        .eq('session_id', sessionId)
        .eq('source', 'correlation');
      if (findings.length > 0) {
        await supabase.from('findings').insert(
          findings.map((f) => ({
            session_id: sessionId,
            org_id: orgId,
            source: 'correlation',
            category: f.category,
            title: f.title,
            description: f.description,
            severity: f.severity,
            confidence: f.confidence,
            at_ms: f.at_ms,
            evidence_refs: f.evidence_refs,
          })),
        );
      }
    },
    async upsertReport(sessionId, orgId, report) {
      const { data, error } = await supabase
        .from('reports')
        .upsert(
          {
            session_id: sessionId,
            org_id: orgId,
            ...report,
          },
          { onConflict: 'session_id' },
        )
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`Failed to upsert report: ${error?.message ?? 'unknown'}`);
      }
      return data.id as string;
    },
    async replaceIssuesAndEvidence(sessionId, reportId, orgId, issues) {
      await supabase.from('issues').delete().eq('session_id', sessionId);
      for (const issue of issues) {
        const { data: insertedIssue } = await supabase
          .from('issues')
          .insert({
            session_id: sessionId,
            report_id: reportId,
            org_id: orgId,
            title: issue.title,
            description: issue.description,
            severity: issue.severity,
            confidence: issue.confidence,
            steps_to_reproduce: issue.steps_to_reproduce,
            suggested_fix: issue.suggested_fix,
            at_ms: issue.at_ms,
          })
          .select('id')
          .single();

        if (insertedIssue && issue.evidence.length > 0) {
          await supabase.from('issue_evidence').insert(
            issue.evidence.map((ev) => ({
              issue_id: insertedIssue.id,
              org_id: orgId,
              asset_id: ev.asset_id,
              segment_id: ev.segment_id,
              offset_ms: ev.offset_ms,
            })),
          );
        }
      }
    },
    async finalizeJobAndSession(jobId, sessionId) {
      await supabase
        .from('analysis_jobs')
        .update({ status: 'done', progress_pct: 100, completed_at: new Date().toISOString() })
        .eq('id', jobId);
      await supabase.from('sessions').update({ status: 'completed' }).eq('id', sessionId);
    },
  };
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const expectedSecret = Deno.env.get('WORKER_SECRET');
  const providedSecret = req.headers.get('x-worker-secret');
  if (!constantTimeEqual(providedSecret, expectedSecret)) {
    return jsonErr('UNAUTHORIZED', 'Invalid worker secret', 401);
  }

  const supabase = createServiceClient();
  const deps = createDeps(supabase);
  const loopStart = Date.now();
  let processedSteps = 0;

  while (Date.now() - loopStart < WORKER_BUDGET_MS) {
    const { data: claimed, error: claimErr } = await supabase.rpc('claim_next_step');
    if (claimErr) {
      return jsonErr('INTERNAL_ERROR', claimErr.message, 500);
    }

    const step = Array.isArray(claimed) ? (claimed[0] as StepRow | undefined) : undefined;
    if (!step) {
      break;
    }

    processedSteps += 1;

    await supabase
      .from('analysis_jobs')
      .update({ status: 'running', started_at: new Date().toISOString() })
      .eq('id', step.job_id)
      .eq('status', 'pending');

    try {
      // Budget check before each step
      const { data: org } = await supabase
        .from('organizations')
        .select('monthly_ai_budget_usd')
        .eq('id', step.org_id)
        .single();
      const monthStart = new Date();
      monthStart.setUTCDate(1);
      const { data: costRows } = await supabase
        .from('ai_cost_daily')
        .select('total_cost_usd')
        .eq('org_id', step.org_id)
        .gte('day', monthStart.toISOString().slice(0, 10));
      const spent = (costRows ?? []).reduce(
        (acc: number, r: { total_cost_usd: number }) => acc + Number(r.total_cost_usd),
        0,
      );
      const budget = Number(org?.monthly_ai_budget_usd ?? 25);
      if (budget > 0 && spent >= budget) {
        throw new Error('BUDGET_EXCEEDED: Monthly AI budget exceeded');
      }

      const result = await executeStepHandler(step, deps);
      if (result.done) {
        await supabase
          .from('job_steps')
          .update({
            status: 'done',
            locked_at: null,
            cursor: result.cursor ?? step.cursor,
            completed_at: new Date().toISOString(),
          })
          .eq('id', step.id);

        const progress = Math.min(100, Math.round(((step.step_order + 1) / TOTAL_STEPS) * 100));
        await supabase
          .from('analysis_jobs')
          .update({ progress_pct: progress })
          .eq('id', step.job_id);
      } else {
        await supabase
          .from('job_steps')
          .update({
            status: 'pending',
            locked_at: null,
            cursor: result.cursor ?? step.cursor,
          })
          .eq('id', step.id);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Step execution failed';
      const stack = err instanceof Error ? err.stack : null;
      const isFinalFailure = step.attempts >= step.max_attempts;

      await supabase.from('error_events').insert({
        org_id: step.org_id,
        session_id: step.session_id,
        source: 'edge',
        message: message.slice(0, 1000),
        stack: stack ? stack.slice(0, 4000) : null,
        metadata: { stepName: step.step_name, attempt: step.attempts },
      });

      if (isFinalFailure) {
        await supabase
          .from('job_steps')
          .update({ status: 'failed', locked_at: null, last_error: message })
          .eq('id', step.id);
        await supabase
          .from('analysis_jobs')
          .update({ status: 'failed', last_error: message })
          .eq('id', step.job_id);
        await supabase.from('sessions').update({ status: 'failed' }).eq('id', step.session_id);
      } else {
        await supabase
          .from('job_steps')
          .update({ status: 'pending', locked_at: null, last_error: message })
          .eq('id', step.id);
      }
    }
  }

  return jsonOk({ processedSteps });
});

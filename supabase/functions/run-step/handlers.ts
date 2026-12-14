import {
  buildCorrelatePrompt,
  buildFramePrompt,
  buildReportPrompt,
  buildScreenshotPrompt,
  correlateIssuesOutputSchema,
  frameFindingsOutputSchema,
  reportOutputSchema,
  screenshotFindingsOutputSchema,
  SYSTEM_QA,
  type CorrelateIssuesOutput,
  type FrameFindingsOutput,
  type ReportOutput,
  type RunInput,
  type RunResult,
  type ScreenshotFindingsOutput,
} from '../_shared/ai-gateway.js';

export interface StepRow {
  id: string;
  job_id: string;
  session_id: string;
  org_id: string;
  step_name: 'transcribe' | 'frames' | 'shots' | 'correlate' | 'dedupe' | 'report' | 'finalize';
  step_order: number;
  status: 'pending' | 'running' | 'done' | 'failed';
  attempts: number;
  max_attempts: number;
  cursor: Record<string, unknown>;
}

export interface HandlerResult {
  done: boolean;
  cursor?: Record<string, unknown>;
}

export interface AssetRecord {
  id: string;
  kind: string;
  storage_path: string;
  mime_type: string | null;
  offset_ms: number;
  label: string | null;
}

export interface SegmentRecord {
  id: string;
  asset_id: string | null;
  start_ms: number;
  end_ms: number;
  text: string;
}

export interface FindingRecord {
  id: string;
  source: string;
  category: string;
  title: string;
  description: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  confidence: number;
  at_ms: number;
  evidence_refs: string[];
}

export interface PipelineDeps {
  runAi: <T>(input: RunInput<T>) => Promise<RunResult<T>>;
  downloadBytes: (bucket: string, path: string) => Promise<Uint8Array>;
  getSession: (sessionId: string) => Promise<{
    id: string;
    title: string;
    platform: string;
    duration_sec: number | null;
    analysis_mode?: 'quick' | 'standard' | 'deep';
  } | null>;
  listAssets: (sessionId: string, kind: string) => Promise<AssetRecord[]>;
  listAllAssetIds: (sessionId: string) => Promise<string[]>;
  listSegments: (
    sessionId: string,
    range?: { minMs: number; maxMs: number },
  ) => Promise<SegmentRecord[]>;
  replaceSegmentsForAsset: (
    sessionId: string,
    orgId: string,
    assetId: string,
    segments: Array<{ start_ms: number; end_ms: number; text: string }>,
  ) => Promise<void>;
  listFindings: (sessionId: string, source?: string) => Promise<FindingRecord[]>;
  insertFindings: (
    sessionId: string,
    orgId: string,
    findings: Array<Omit<FindingRecord, 'id'>>,
  ) => Promise<void>;
  replaceCorrelationFindings: (
    sessionId: string,
    orgId: string,
    findings: Array<Omit<FindingRecord, 'id'>>,
  ) => Promise<void>;
  upsertReport: (
    sessionId: string,
    orgId: string,
    report: {
      summary: string;
      technical_analysis: string;
      recommendations: string;
      markdown: string;
    },
  ) => Promise<string>;
  replaceIssuesAndEvidence: (
    sessionId: string,
    reportId: string,
    orgId: string,
    issues: Array<{
      title: string;
      description: string;
      severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
      confidence: number;
      steps_to_reproduce: string[];
      suggested_fix: string;
      at_ms: number;
      evidence: Array<{ asset_id: string | null; segment_id: string | null; offset_ms: number }>;
    }>,
  ) => Promise<void>;
  finalizeJobAndSession: (jobId: string, sessionId: string) => Promise<void>;
}

const SEVERITY_RANK: Record<string, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

export function dedupeFindings(findings: FindingRecord[]): Array<Omit<FindingRecord, 'id'>> {
  const merged: Array<Omit<FindingRecord, 'id'>> = [];

  for (const f of findings) {
    const normTitle = f.title.trim().toLowerCase();
    const existing = merged.find(
      (m) => m.title.trim().toLowerCase() === normTitle && Math.abs(m.at_ms - f.at_ms) <= 30_000,
    );

    if (!existing) {
      merged.push({
        source: 'correlation',
        category: f.category,
        title: f.title,
        description: f.description,
        severity: f.severity,
        confidence: f.confidence,
        at_ms: f.at_ms,
        evidence_refs: Array.from(new Set(f.evidence_refs)),
      });
    } else {
      existing.evidence_refs = Array.from(new Set([...existing.evidence_refs, ...f.evidence_refs]));
      if ((SEVERITY_RANK[f.severity] ?? 0) > (SEVERITY_RANK[existing.severity] ?? 0)) {
        existing.severity = f.severity;
      }
      if (f.confidence > existing.confidence) {
        existing.confidence = f.confidence;
      }
    }
  }

  return merged;
}

export async function executeStepHandler(
  step: StepRow,
  deps: PipelineDeps,
): Promise<HandlerResult> {
  switch (step.step_name) {
    case 'transcribe': {
      const chunks = await deps.listAssets(step.session_id, 'audio_chunk');
      const processedIds = Array.isArray(step.cursor['processedAssetIds'])
        ? (step.cursor['processedAssetIds'] as string[])
        : [];
      const nextChunk = chunks.find((c) => !processedIds.includes(c.id));
      if (!nextChunk) {
        return { done: true, cursor: { processedAssetIds: processedIds } };
      }

      const bytes = await deps.downloadBytes('recordings', nextChunk.storage_path);
      const res = await deps.runAi<string>({
        task: 'transcribe',
        prompt: '',
        audio: {
          bytes,
          filename: nextChunk.storage_path.split('/').pop() ?? 'audio.webm',
          mimeType: nextChunk.mime_type ?? 'audio/webm',
        },
        orgId: step.org_id,
        sessionId: step.session_id,
      });

      const parsed = JSON.parse(res.text) as {
        segments?: Array<{ start?: number; end?: number; text?: string }>;
      };
      const segments = (parsed.segments ?? [])
        .filter((s) => typeof s.text === 'string' && s.text.trim().length > 0)
        .map((s) => {
          const startMs = nextChunk.offset_ms + Math.max(0, Math.round((s.start ?? 0) * 1000));
          const endMs = Math.max(
            startMs,
            nextChunk.offset_ms + Math.max(0, Math.round((s.end ?? 0) * 1000)),
          );
          return {
            start_ms: startMs,
            end_ms: endMs,
            text: (s.text ?? '').trim(),
          };
        });

      await deps.replaceSegmentsForAsset(step.session_id, step.org_id, nextChunk.id, segments);

      const updatedIds = [...processedIds, nextChunk.id];
      const remaining = chunks.some((c) => !updatedIds.includes(c.id));
      return { done: !remaining, cursor: { processedAssetIds: updatedIds } };
    }

    case 'frames': {
      const session = await deps.getSession(step.session_id);
      if (session?.analysis_mode === 'quick') {
        return { done: true, cursor: { skippedForQuickMode: true } };
      }
      const keyframes = await deps.listAssets(step.session_id, 'keyframe');
      const startIdx = typeof step.cursor['nextIndex'] === 'number' ? step.cursor['nextIndex'] : 0;
      const batch = keyframes.slice(startIdx, startIdx + 8);
      if (batch.length === 0) {
        return { done: true, cursor: { nextIndex: startIdx } };
      }

      const images = await Promise.all(
        batch.map(async (asset) => {
          const bytes = await deps.downloadBytes('screenshots', asset.storage_path);
          return {
            mimeType: asset.mime_type ?? 'image/jpeg',
            base64Data: bytesToBase64(bytes),
          };
        }),
      );

      const prompt = buildFramePrompt(
        batch.map((asset, index) => ({
          index,
          assetId: asset.id,
          offsetMs: asset.offset_ms,
        })),
      );

      const res = await deps.runAi<FrameFindingsOutput>({
        task: 'vision_frames',
        systemPrompt: SYSTEM_QA,
        prompt,
        images,
        schema: frameFindingsOutputSchema,
        orgId: step.org_id,
        sessionId: step.session_id,
      });

      await deps.insertFindings(
        step.session_id,
        step.org_id,
        res.data.findings.map((f: FrameFindingsOutput['findings'][number]) => ({
          source: 'frame',
          category: f.category,
          title: f.title,
          description: f.description,
          severity: f.severity,
          confidence: f.confidence,
          at_ms: f.atMs,
          evidence_refs: f.evidenceRefs,
        })),
      );

      const nextIndex = startIdx + batch.length;
      return { done: nextIndex >= keyframes.length, cursor: { nextIndex } };
    }

    case 'shots': {
      const shots = await deps.listAssets(step.session_id, 'screenshot');
      const idx = typeof step.cursor['nextIndex'] === 'number' ? step.cursor['nextIndex'] : 0;
      const shot = shots[idx];
      if (!shot) {
        return { done: true, cursor: { nextIndex: idx } };
      }

      const bytes = await deps.downloadBytes('screenshots', shot.storage_path);
      const nearby = await deps.listSegments(step.session_id, {
        minMs: Math.max(0, shot.offset_ms - 20_000),
        maxMs: shot.offset_ms + 20_000,
      });

      const prompt = buildScreenshotPrompt({
        assetId: shot.id,
        offsetMs: shot.offset_ms,
        label: shot.label ?? undefined,
        nearbySegments: nearby.map((s) => ({
          segmentId: s.id,
          startMs: s.start_ms,
          endMs: s.end_ms,
          text: s.text,
        })),
      });

      const res = await deps.runAi<ScreenshotFindingsOutput>({
        task: 'vision_screenshot',
        systemPrompt: SYSTEM_QA,
        prompt,
        images: [{ mimeType: shot.mime_type ?? 'image/png', base64Data: bytesToBase64(bytes) }],
        schema: screenshotFindingsOutputSchema,
        orgId: step.org_id,
        sessionId: step.session_id,
      });

      await deps.insertFindings(
        step.session_id,
        step.org_id,
        res.data.findings.map((f: ScreenshotFindingsOutput['findings'][number]) => ({
          source: 'screenshot',
          category: f.category,
          title: f.title,
          description: f.description,
          severity: f.severity,
          confidence: f.confidence,
          at_ms: f.atMs,
          evidence_refs: f.evidenceRefs,
        })),
      );

      const nextIndex = idx + 1;
      return { done: nextIndex >= shots.length, cursor: { nextIndex } };
    }

    case 'correlate': {
      const [findings, segments] = await Promise.all([
        deps.listFindings(step.session_id),
        deps.listSegments(step.session_id),
      ]);

      const rawFindings = findings.filter((f) => f.source !== 'correlation');
      const prompt = buildCorrelatePrompt({
        findings: rawFindings.map((f) => ({
          id: f.id,
          atMs: f.at_ms,
          category: f.category,
          title: f.title,
          description: f.description,
          severity: f.severity,
          confidence: f.confidence,
        })),
        segments: segments.map((s) => ({
          id: s.id,
          startMs: s.start_ms,
          endMs: s.end_ms,
          text: s.text,
        })),
      });

      const res = await deps.runAi<CorrelateIssuesOutput>({
        task: 'correlate',
        systemPrompt: SYSTEM_QA,
        prompt,
        schema: correlateIssuesOutputSchema,
        orgId: step.org_id,
        sessionId: step.session_id,
      });

      await deps.replaceCorrelationFindings(
        step.session_id,
        step.org_id,
        res.data.issues.map((issue: CorrelateIssuesOutput['issues'][number]) => ({
          source: 'correlation',
          category: issue.category,
          title: issue.title,
          description: issue.description,
          severity: issue.severity,
          confidence: issue.confidence,
          at_ms: issue.atMs,
          evidence_refs: issue.evidenceRefs,
        })),
      );

      return { done: true };
    }

    case 'dedupe': {
      const correlated = await deps.listFindings(step.session_id, 'correlation');
      const deduped = dedupeFindings(correlated);
      await deps.replaceCorrelationFindings(step.session_id, step.org_id, deduped);
      return { done: true };
    }

    case 'report': {
      const [session, correlated, validAssetIds, segments] = await Promise.all([
        deps.getSession(step.session_id),
        deps.listFindings(step.session_id, 'correlation'),
        deps.listAllAssetIds(step.session_id),
        deps.listSegments(step.session_id),
      ]);

      const assetSet = new Set(validAssetIds);
      const segmentSet = new Set(segments.map((s) => s.id));

      const reportPrompt = buildReportPrompt({
        sessionTitle: session?.title ?? 'QA Session',
        platform: session?.platform ?? 'other',
        durationMs: (session?.duration_sec ?? 0) * 1000,
        issues: correlated.map((c) => ({
          title: c.title,
          severity: c.severity,
          atMs: c.at_ms,
          description: c.description,
          stepsToReproduce: [c.description],
          evidenceRefs: c.evidence_refs,
        })),
      });

      const res = await deps.runAi<ReportOutput>({
        task: 'report',
        systemPrompt: SYSTEM_QA,
        prompt: reportPrompt,
        schema: reportOutputSchema,
        orgId: step.org_id,
        sessionId: step.session_id,
      });

      const reportId = await deps.upsertReport(step.session_id, step.org_id, {
        summary: res.data.summary,
        technical_analysis: res.data.technicalAnalysis,
        recommendations: res.data.recommendations,
        markdown: res.data.markdown,
      });

      const issuesPayload = correlated.map((c) => {
        const resolvedEvidence: Array<{
          asset_id: string | null;
          segment_id: string | null;
          offset_ms: number;
        }> = [];

        for (const ref of c.evidence_refs) {
          const match = /^\[(A|S):([^\]]+)\]$/.exec(ref);
          if (!match) continue;
          const kind = match[1];
          const id = match[2];
          if (!id) continue;

          if (kind === 'A' && assetSet.has(id)) {
            resolvedEvidence.push({ asset_id: id, segment_id: null, offset_ms: c.at_ms });
          } else if (kind === 'S' && segmentSet.has(id)) {
            resolvedEvidence.push({ asset_id: null, segment_id: id, offset_ms: c.at_ms });
          }
          // Unresolvable refs are intentionally dropped.
        }

        return {
          title: c.title,
          description: c.description,
          severity: c.severity,
          confidence: c.confidence,
          steps_to_reproduce: [c.description],
          suggested_fix: '',
          at_ms: c.at_ms,
          evidence: resolvedEvidence,
        };
      });

      await deps.replaceIssuesAndEvidence(step.session_id, reportId, step.org_id, issuesPayload);
      return { done: true };
    }

    case 'finalize': {
      await deps.finalizeJobAndSession(step.job_id, step.session_id);
      return { done: true };
    }
  }
}

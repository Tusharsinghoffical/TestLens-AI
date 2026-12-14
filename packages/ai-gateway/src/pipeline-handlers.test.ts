import { describe, expect, it, vi } from 'vitest';
import {
  dedupeFindings,
  executeStepHandler,
  type PipelineDeps,
  type StepRow,
} from '../../../supabase/functions/run-step/handlers';

function baseStep(stepName: StepRow['step_name'], cursor: Record<string, unknown> = {}): StepRow {
  return {
    id: 'step-1',
    job_id: 'job-1',
    session_id: 'sess-1',
    org_id: 'org-1',
    step_name: stepName,
    step_order: 0,
    status: 'running',
    attempts: 1,
    max_attempts: 3,
    cursor,
  };
}

function makeDeps(overrides: Partial<PipelineDeps> = {}): PipelineDeps {
  return {
    runAi: vi.fn(),
    downloadBytes: vi.fn(async () => new Uint8Array([1, 2, 3])),
    getSession: vi.fn(async () => ({
      id: 'sess-1',
      title: 'Checkout test',
      platform: 'google_meet',
      duration_sec: 120,
    })),
    listAssets: vi.fn(async () => []),
    listAllAssetIds: vi.fn(async () => ['asset-valid']),
    listSegments: vi.fn(async () => [
      { id: 'seg-valid', asset_id: 'asset-audio', start_ms: 1000, end_ms: 4000, text: 'Error 500' },
    ]),
    replaceSegmentsForAsset: vi.fn(async () => undefined),
    listFindings: vi.fn(async () => []),
    insertFindings: vi.fn(async () => undefined),
    replaceCorrelationFindings: vi.fn(async () => undefined),
    upsertReport: vi.fn(async () => 'report-1'),
    replaceIssuesAndEvidence: vi.fn(async () => undefined),
    finalizeJobAndSession: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe('run-step pipeline handlers', () => {
  it('transcribe processes 1 chunk per call and offsets timestamps', async () => {
    const replaceSegmentsForAsset = vi.fn(async () => undefined);
    const deps = makeDeps({
      listAssets: vi.fn(async () => [
        {
          id: 'chunk-1',
          kind: 'audio_chunk',
          storage_path: 'org-1/sess-1/audio_chunk/001.webm',
          mime_type: 'audio/webm',
          offset_ms: 10_000,
          label: null,
        },
        {
          id: 'chunk-2',
          kind: 'audio_chunk',
          storage_path: 'org-1/sess-1/audio_chunk/002.webm',
          mime_type: 'audio/webm',
          offset_ms: 20_000,
          label: null,
        },
      ]),
      runAi: vi.fn(async () => ({
        data: '',
        text: JSON.stringify({ segments: [{ start: 1.5, end: 3.0, text: 'Button broken' }] }),
        provider: 'groq' as const,
        model: 'whisper-large-v3-turbo',
        cached: false,
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: 10,
        costUsd: 0,
      })) as PipelineDeps['runAi'],
      replaceSegmentsForAsset,
    });

    const res = await executeStepHandler(baseStep('transcribe'), deps);
    expect(res.done).toBe(false);
    expect(res.cursor).toEqual({ processedAssetIds: ['chunk-1'] });
    expect(replaceSegmentsForAsset).toHaveBeenCalledWith('sess-1', 'org-1', 'chunk-1', [
      { start_ms: 11_500, end_ms: 13_000, text: 'Button broken' },
    ]);
  });

  it('dedupeFindings merges same-title findings within 30s', () => {
    const deduped = dedupeFindings([
      {
        id: 'f1',
        source: 'correlation',
        category: 'api_error',
        title: 'Checkout 500 error',
        description: 'd1',
        severity: 'medium',
        confidence: 0.7,
        at_ms: 10_000,
        evidence_refs: ['[A:a1]'],
      },
      {
        id: 'f2',
        source: 'correlation',
        category: 'api_error',
        title: '  checkout 500 error ',
        description: 'd2',
        severity: 'critical',
        confidence: 0.95,
        at_ms: 25_000,
        evidence_refs: ['[S:s1]'],
      },
    ]);

    expect(deduped).toHaveLength(1);
    expect(deduped[0]?.severity).toBe('critical');
    expect(deduped[0]?.confidence).toBe(0.95);
    expect(deduped[0]?.evidence_refs).toEqual(['[A:a1]', '[S:s1]']);
  });

  it('report drops unresolvable evidence refs and writes resolved evidence', async () => {
    const replaceIssuesAndEvidence = vi.fn(async () => undefined);
    const deps = makeDeps({
      listFindings: vi.fn(async () => [
        {
          id: 'f1',
          source: 'correlation',
          category: 'api_error',
          title: '500 Error',
          description: 'Server returned 500',
          severity: 'high' as const,
          confidence: 0.9,
          at_ms: 2000,
          evidence_refs: [
            '[A:asset-valid]',
            '[A:asset-missing]',
            '[S:seg-valid]',
            '[S:seg-missing]',
          ],
        },
      ]),
      runAi: vi.fn(async () => ({
        data: {
          summary: 'Summary',
          technicalAnalysis: 'Tech',
          recommendations: 'Fix',
          markdown: '# Report',
        },
        text: '{}',
        provider: 'gemini' as const,
        model: 'gemini-2.5-pro',
        cached: false,
        inputTokens: 100,
        outputTokens: 50,
        latencyMs: 20,
        costUsd: 0.001,
      })) as PipelineDeps['runAi'],
      replaceIssuesAndEvidence,
    });

    const res = await executeStepHandler(baseStep('report'), deps);
    expect(res.done).toBe(true);
    expect(replaceIssuesAndEvidence).toHaveBeenCalledWith('sess-1', 'report-1', 'org-1', [
      expect.objectContaining({
        title: '500 Error',
        evidence: [
          { asset_id: 'asset-valid', segment_id: null, offset_ms: 2000 },
          { asset_id: null, segment_id: 'seg-valid', offset_ms: 2000 },
        ],
      }),
    ]);
  });

  it('finalize marks job and session done', async () => {
    const finalizeJobAndSession = vi.fn(async () => undefined);
    const deps = makeDeps({ finalizeJobAndSession });

    const res = await executeStepHandler(baseStep('finalize'), deps);
    expect(res.done).toBe(true);
    expect(finalizeJobAndSession).toHaveBeenCalledWith('job-1', 'sess-1');
  });
});

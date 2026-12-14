import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreSessionEval, type EvalLabel, type EvalSessionScore } from './eval-scoring';
import { run } from './gateway';
import {
  buildCorrelatePrompt,
  correlateIssuesOutputSchema,
  SYSTEM_QA,
  type CorrelateIssuesOutput,
} from './prompts';

interface FixtureTranscript {
  id: string;
  start_ms: number;
  end_ms: number;
  text: string;
}

interface FixtureFinding {
  id: string;
  asset_id?: string;
  at_ms: number;
  category: string;
  title: string;
  description: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  confidence: number;
}

function createMockCorrelateFetch(
  findings: FixtureFinding[],
  segments: FixtureTranscript[],
): typeof fetch {
  return (async () => {
    const issues: CorrelateIssuesOutput['issues'] = findings.map((f) => {
      const nearbySeg = segments.find(
        (s) => Math.abs((s.start_ms + s.end_ms) / 2 - f.at_ms) <= 15_000,
      );
      const refs: string[] = [];
      if (f.asset_id) refs.push(`[A:${f.asset_id}]`);
      if (nearbySeg) refs.push(`[S:${nearbySeg.id}]`);
      if (refs.length === 0) refs.push(`[A:${f.id}]`);

      return {
        title: f.title,
        category: f.category,
        description: f.description,
        severity: f.severity,
        confidence: f.confidence,
        atMs: f.at_ms,
        stepsToReproduce: [`Observe issue at ${f.at_ms}ms: ${f.description}`],
        suggestedFix: `Investigate ${f.category} around ${f.at_ms}ms.`,
        evidenceRefs: refs,
      };
    });

    const payload = {
      candidates: [{ content: { parts: [{ text: JSON.stringify({ issues }) }] } }],
      usageMetadata: { promptTokenCount: 450, candidatesTokenCount: 220 },
    };

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

async function main(): Promise<void> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, '../../..');
  const sessionsDir = path.join(repoRoot, 'evals/sessions');

  const entries = await fs.readdir(sessionsDir, { withFileTypes: true });
  const sessionDirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();

  const originalFetch = globalThis.fetch;
  process.env['GEMINI_API_KEY'] = process.env['GEMINI_API_KEY'] || 'eval-mock-key';

  const scores: EvalSessionScore[] = [];

  try {
    for (const dirName of sessionDirs) {
      const dir = path.join(sessionsDir, dirName);
      const labels = JSON.parse(
        await fs.readFile(path.join(dir, 'labels.json'), 'utf8'),
      ) as EvalLabel[];
      const segments = JSON.parse(
        await fs.readFile(path.join(dir, 'transcript.json'), 'utf8'),
      ) as FixtureTranscript[];
      const findings = JSON.parse(
        await fs.readFile(path.join(dir, 'findings.json'), 'utf8'),
      ) as FixtureFinding[];

      globalThis.fetch = createMockCorrelateFetch(findings, segments);

      const prompt = buildCorrelatePrompt({
        findings: findings.map((f) => ({
          id: f.id,
          assetId: f.asset_id,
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

      const result = await run(
        {
          task: 'correlate',
          systemPrompt: SYSTEM_QA,
          prompt,
          schema: correlateIssuesOutputSchema,
          skipCache: true,
        },
        { baseDelayMs: 0 },
      );

      scores.push(scoreSessionEval(dirName, labels, result.data.issues, result.costUsd));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }

  const totalLabels = scores.reduce((acc, s) => acc + s.labels, 0);
  const totalPred = scores.reduce((acc, s) => acc + s.predicted, 0);
  const totalMatched = scores.reduce((acc, s) => acc + s.matched, 0);
  const totalCost = scores.reduce((acc, s) => acc + s.costUsd, 0);
  const avgEvidenceRate =
    scores.length > 0 ? scores.reduce((acc, s) => acc + s.evidenceLinkRate, 0) / scores.length : 0;

  console.table(
    scores.map((s) => ({
      Session: s.session,
      Labels: s.labels,
      Predicted: s.predicted,
      Matched: s.matched,
      Precision: pct(s.precision),
      Recall: pct(s.recall),
      'Evidence-Link': pct(s.evidenceLinkRate),
      'Cost (USD)': `$${s.costUsd.toFixed(6)}`,
    })),
  );

  console.log('Overall:', {
    sessions: scores.length,
    precision: pct(totalPred > 0 ? totalMatched / totalPred : 0),
    recall: pct(totalLabels > 0 ? totalMatched / totalLabels : 0),
    evidenceLinkRate: pct(avgEvidenceRate),
    totalCostUsd: `$${totalCost.toFixed(6)}`,
  });
}

void main();

import { EVIDENCE_REF_REGEX, type CorrelateIssuesOutput } from './prompts';

export interface EvalLabel {
  at_ms: number;
  category: string;
  title: string;
}

export interface EvalSessionScore {
  session: string;
  labels: number;
  predicted: number;
  matched: number;
  precision: number;
  recall: number;
  evidenceLinkRate: number;
  costUsd: number;
}

const MATCH_WINDOW_MS = 15_000;

export function scoreSessionEval(
  session: string,
  labels: EvalLabel[],
  predictedIssues: CorrelateIssuesOutput['issues'],
  costUsd: number,
): EvalSessionScore {
  const usedLabelIndices = new Set<number>();
  let matched = 0;

  for (const issue of predictedIssues) {
    const idx = labels.findIndex(
      (label, i) =>
        !usedLabelIndices.has(i) &&
        label.category.toLowerCase() === issue.category.toLowerCase() &&
        Math.abs(label.at_ms - issue.atMs) <= MATCH_WINDOW_MS,
    );

    if (idx !== -1) {
      usedLabelIndices.add(idx);
      matched += 1;
    }
  }

  const linkedCount = predictedIssues.filter((issue) =>
    issue.evidenceRefs.some((ref) => EVIDENCE_REF_REGEX.test(ref)),
  ).length;

  const precision = predictedIssues.length > 0 ? matched / predictedIssues.length : 0;
  const recall = labels.length > 0 ? matched / labels.length : 0;
  const evidenceLinkRate = predictedIssues.length > 0 ? linkedCount / predictedIssues.length : 0;

  return {
    session,
    labels: labels.length,
    predicted: predictedIssues.length,
    matched,
    precision,
    recall,
    evidenceLinkRate,
    costUsd,
  };
}

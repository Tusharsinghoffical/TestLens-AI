import type { AiLogEntry, GatewayStorageAdapter, Provider } from './types';

export function estimateCostUsd(
  provider: Provider,
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  if (provider === 'ollama') {
    return 0;
  }

  let inRatePer1M = 0.1;
  let outRatePer1M = 0.4;

  if (provider === 'gemini') {
    if (model.includes('pro')) {
      inRatePer1M = 1.25;
      outRatePer1M = 5.0;
    } else {
      inRatePer1M = 0.15;
      outRatePer1M = 0.6;
    }
  } else if (provider === 'groq') {
    inRatePer1M = 0.59;
    outRatePer1M = 0.79;
  }

  const cost = (inputTokens * inRatePer1M + outputTokens * outRatePer1M) / 1_000_000;
  return Number(cost.toFixed(6));
}

export async function logAiCall(
  storage: GatewayStorageAdapter | undefined,
  entry: AiLogEntry,
): Promise<void> {
  if (!storage) {
    return;
  }
  try {
    // Metadata only: never log prompts, images, or transcripts.
    await storage.insertLog({
      orgId: entry.orgId,
      sessionId: entry.sessionId,
      task: entry.task,
      provider: entry.provider,
      model: entry.model,
      inputTokens: entry.inputTokens,
      outputTokens: entry.outputTokens,
      latencyMs: entry.latencyMs,
      costUsd: entry.costUsd,
      status: entry.status,
      attempt: entry.attempt,
      errorCode: entry.errorCode,
    });
  } catch {
    // Logging failures must never break a request.
  }
}

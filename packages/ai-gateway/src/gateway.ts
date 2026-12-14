import { AppError } from '@testlens/shared';
import { buildCacheKey, lookupCache, writeCache } from './cache';
import { estimateCostUsd, logAiCall } from './log';
import { callGemini } from './providers/gemini';
import { callGroqChat, callGroqTranscribe } from './providers/groq';
import { callOllama } from './providers/ollama';
import { getCandidatesForTask } from './router';
import {
  ProviderError,
  type Candidate,
  type GatewayStorageAdapter,
  type ProviderResponse,
  type RunInput,
  type RunResult,
} from './types';

export interface GatewayOptions {
  storage?: GatewayStorageAdapter;
  maxAttemptsPerCandidate?: number;
  baseDelayMs?: number;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(attempt: number, baseDelayMs: number): number {
  if (baseDelayMs <= 0) {
    return 0;
  }
  const exp = baseDelayMs * 2 ** (attempt - 1);
  const jitter = Math.floor(Math.random() * Math.max(1, baseDelayMs));
  return exp + jitter;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1] ? fenced[1].trim() : trimmed;
}

async function invokeCandidate(
  candidate: Candidate,
  input: RunInput<unknown>,
  overridePrompt?: string,
): Promise<ProviderResponse> {
  const prompt = overridePrompt ?? input.prompt;
  const jsonMode = Boolean(input.schema || input.jsonMode);

  if (input.task === 'transcribe') {
    if (!input.audio) {
      throw new ProviderError('Audio input is required for transcribe task', {
        retryable: false,
        code: 'MISSING_AUDIO',
      });
    }
    return callGroqTranscribe({
      model: candidate.model,
      audio: input.audio,
      prompt,
      timeoutMs: candidate.timeoutMs,
    });
  }

  switch (candidate.provider) {
    case 'gemini':
      return callGemini({
        model: candidate.model,
        systemPrompt: input.systemPrompt,
        prompt,
        images: overridePrompt ? undefined : input.images,
        jsonMode,
        timeoutMs: candidate.timeoutMs,
      });
    case 'groq':
      return callGroqChat({
        model: candidate.model,
        systemPrompt: input.systemPrompt,
        prompt,
        images: overridePrompt ? undefined : input.images,
        jsonMode,
        timeoutMs: candidate.timeoutMs,
      });
    case 'ollama':
      return callOllama({
        model: candidate.model,
        systemPrompt: input.systemPrompt,
        prompt,
        images: overridePrompt ? undefined : input.images,
        jsonMode,
        timeoutMs: candidate.timeoutMs,
      });
  }
}

function parseAndValidate<T>(
  text: string,
  schema: RunInput<T>['schema'],
): { ok: true; data: T } | { ok: false; error: string } {
  if (!schema) {
    return { ok: true, data: text as T };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(extractJsonText(text));
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax',
    };
  }

  const result = schema.safeParse(parsedJson);
  if (!result.success) {
    return {
      ok: false,
      error: JSON.stringify(result.error.flatten()),
    };
  }

  return { ok: true, data: result.data };
}

export async function run<T = string>(
  input: RunInput<T>,
  options: GatewayOptions = {},
): Promise<RunResult<T>> {
  const maxAttempts = options.maxAttemptsPerCandidate ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 300;
  const cacheable = !input.skipCache && input.task !== 'transcribe';

  let cacheKey: string | null = null;
  if (cacheable) {
    cacheKey = await buildCacheKey({
      task: input.task,
      systemPrompt: input.systemPrompt,
      prompt: input.prompt,
      images: input.images,
    });

    const cached = await lookupCache(options.storage, cacheKey);
    if (cached) {
      const validated = input.schema
        ? input.schema.safeParse(cached.responseJson)
        : ({ success: true, data: cached.responseJson as T } as const);

      if (validated.success) {
        await logAiCall(options.storage, {
          orgId: input.orgId,
          sessionId: input.sessionId,
          task: input.task,
          provider: cached.provider,
          model: cached.model,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: 0,
          costUsd: 0,
          status: 'cached',
          attempt: 1,
        });

        return {
          data: validated.data,
          text:
            typeof cached.responseJson === 'string'
              ? cached.responseJson
              : JSON.stringify(cached.responseJson),
          provider: cached.provider,
          model: cached.model,
          cached: true,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: 0,
          costUsd: 0,
        };
      }
    }
  }

  const candidates = getCandidatesForTask(input.task);

  for (const candidate of candidates) {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const startMs = Date.now();
      try {
        const response = await invokeCandidate(candidate, input);
        const latencyMs = Date.now() - startMs;

        const validated = parseAndValidate(response.text, input.schema);
        if (validated.ok) {
          const costUsd = estimateCostUsd(
            candidate.provider,
            candidate.model,
            response.inputTokens,
            response.outputTokens,
          );

          await logAiCall(options.storage, {
            orgId: input.orgId,
            sessionId: input.sessionId,
            task: input.task,
            provider: candidate.provider,
            model: candidate.model,
            inputTokens: response.inputTokens,
            outputTokens: response.outputTokens,
            latencyMs,
            costUsd,
            status: 'ok',
            attempt,
          });

          if (cacheable && cacheKey) {
            await writeCache(options.storage, {
              cacheKey,
              task: input.task,
              provider: candidate.provider,
              model: candidate.model,
              responseJson: validated.data,
            });
          }

          return {
            data: validated.data,
            text: response.text,
            provider: candidate.provider,
            model: candidate.model,
            cached: false,
            inputTokens: response.inputTokens,
            outputTokens: response.outputTokens,
            latencyMs,
            costUsd,
          };
        }

        // Single JSON repair attempt when schema validation or JSON parsing fails.
        const repairPrompt = [
          'Fix the following output so it is valid JSON matching the required schema. Return JSON only.',
          `Validation error: ${validated.error}`,
          `Invalid output:\n${response.text.slice(0, 4000)}`,
        ].join('\n\n');

        const repairStart = Date.now();
        const repaired = await invokeCandidate(candidate, input, repairPrompt);
        const repairValidated = parseAndValidate(repaired.text, input.schema);
        const totalLatency = latencyMs + (Date.now() - repairStart);

        if (repairValidated.ok) {
          const totalIn = response.inputTokens + repaired.inputTokens;
          const totalOut = response.outputTokens + repaired.outputTokens;
          const costUsd = estimateCostUsd(candidate.provider, candidate.model, totalIn, totalOut);

          await logAiCall(options.storage, {
            orgId: input.orgId,
            sessionId: input.sessionId,
            task: input.task,
            provider: candidate.provider,
            model: candidate.model,
            inputTokens: totalIn,
            outputTokens: totalOut,
            latencyMs: totalLatency,
            costUsd,
            status: 'ok',
            attempt,
          });

          if (cacheable && cacheKey) {
            await writeCache(options.storage, {
              cacheKey,
              task: input.task,
              provider: candidate.provider,
              model: candidate.model,
              responseJson: repairValidated.data,
            });
          }

          return {
            data: repairValidated.data,
            text: repaired.text,
            provider: candidate.provider,
            model: candidate.model,
            cached: false,
            inputTokens: totalIn,
            outputTokens: totalOut,
            latencyMs: totalLatency,
            costUsd,
          };
        }

        await logAiCall(options.storage, {
          orgId: input.orgId,
          sessionId: input.sessionId,
          task: input.task,
          provider: candidate.provider,
          model: candidate.model,
          inputTokens: response.inputTokens + repaired.inputTokens,
          outputTokens: response.outputTokens + repaired.outputTokens,
          latencyMs: totalLatency,
          costUsd: 0,
          status: 'error',
          attempt,
          errorCode: 'SCHEMA_VALIDATION_FAILED',
        });
        break; // Move to next candidate after failed repair.
      } catch (err) {
        const latencyMs = Date.now() - startMs;
        const providerErr =
          err instanceof ProviderError
            ? err
            : new ProviderError(err instanceof Error ? err.message : 'Unknown provider error', {
                retryable: false,
              });

        await logAiCall(options.storage, {
          orgId: input.orgId,
          sessionId: input.sessionId,
          task: input.task,
          provider: candidate.provider,
          model: candidate.model,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs,
          costUsd: 0,
          status: 'error',
          attempt,
          errorCode: providerErr.code,
        });

        if (!providerErr.retryable || attempt === maxAttempts) {
          break;
        }

        await sleep(computeBackoffMs(attempt, baseDelayMs));
      }
    }
  }

  throw new AppError('AI_UNAVAILABLE', `All AI providers failed for task "${input.task}"`);
}

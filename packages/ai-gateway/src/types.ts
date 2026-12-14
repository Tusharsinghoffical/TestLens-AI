import type { ZodType, ZodTypeDef } from 'zod';

export type Task =
  | 'vision_frames'
  | 'vision_screenshot'
  | 'correlate'
  | 'report'
  | 'fast_text'
  | 'transcribe'
  | 'json_repair';

export type Provider = 'gemini' | 'groq' | 'ollama';

export interface Candidate {
  provider: Provider;
  model: string;
  timeoutMs: number;
}

export interface InlineImage {
  mimeType: string;
  base64Data: string;
}

export interface AudioInput {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  language?: string;
}

export interface RunInput<T = unknown> {
  task: Task;
  systemPrompt?: string;
  prompt: string;
  images?: InlineImage[];
  audio?: AudioInput;
  schema?: ZodType<T, ZodTypeDef, unknown>;
  jsonMode?: boolean;
  orgId?: string;
  sessionId?: string;
  skipCache?: boolean;
}

export interface ProviderResponse {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface RunResult<T = unknown> {
  data: T;
  text: string;
  provider: Provider;
  model: string;
  cached: boolean;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  costUsd: number;
}

export interface AiCacheEntry {
  cacheKey: string;
  task: Task;
  provider: Provider;
  model: string;
  responseJson: unknown;
  expiresAt: string;
}

export interface AiLogEntry {
  orgId?: string;
  sessionId?: string;
  task: Task;
  provider: Provider;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  costUsd: number;
  status: 'ok' | 'error' | 'cached';
  attempt: number;
  errorCode?: string;
}

export interface GatewayStorageAdapter {
  getCache(cacheKey: string): Promise<AiCacheEntry | null>;
  setCache(entry: AiCacheEntry): Promise<void>;
  insertLog(entry: AiLogEntry): Promise<void>;
}

export class ProviderError extends Error {
  readonly status?: number;
  readonly retryable: boolean;
  readonly code: string;

  constructor(message: string, opts: { status?: number; retryable: boolean; code?: string }) {
    super(message);
    this.name = 'ProviderError';
    this.status = opts.status;
    this.retryable = opts.retryable;
    this.code = opts.code ?? (opts.status ? `HTTP_${opts.status}` : 'PROVIDER_ERROR');
  }
}

export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AppError } from '@testlens/shared';
import { run } from './gateway';
import { getCandidatesForTask } from './router';
import type { AiCacheEntry, AiLogEntry, GatewayStorageAdapter } from './types';

const outputSchema = z.object({
  summary: z.string(),
  count: z.number(),
});

function createMemoryStorage(): {
  adapter: GatewayStorageAdapter;
  cache: Map<string, AiCacheEntry>;
  logs: AiLogEntry[];
} {
  const cache = new Map<string, AiCacheEntry>();
  const logs: AiLogEntry[] = [];
  return {
    cache,
    logs,
    adapter: {
      async getCache(key) {
        return cache.get(key) ?? null;
      },
      async setCache(entry) {
        cache.set(entry.cacheKey, entry);
      },
      async insertLog(entry) {
        logs.push(entry);
      },
    },
  };
}

function geminiOkResponse(text: string) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 25 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function groqOkResponse(text: string) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: text } }],
      usage: { prompt_tokens: 80, completion_tokens: 20 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

describe('router', () => {
  afterEach(() => {
    delete process.env['OLLAMA_ENABLED'];
  });

  it('filters out ollama unless OLLAMA_ENABLED=true', () => {
    delete process.env['OLLAMA_ENABLED'];
    expect(getCandidatesForTask('correlate').some((c) => c.provider === 'ollama')).toBe(false);

    process.env['OLLAMA_ENABLED'] = 'true';
    expect(getCandidatesForTask('correlate').some((c) => c.provider === 'ollama')).toBe(true);
  });
});

describe('ai-gateway run()', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env['GEMINI_API_KEY'] = 'test-gemini-key';
    process.env['GROQ_API_KEY'] = 'test-groq-key';
    delete process.env['OLLAMA_ENABLED'];
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('retries on 429 and succeeds on second attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(geminiOkResponse('{"summary":"retried ok","count":2}'));
    globalThis.fetch = fetchMock as typeof fetch;

    const { adapter, logs } = createMemoryStorage();
    const res = await run(
      { task: 'correlate', prompt: 'Analyze timeline', schema: outputSchema },
      { storage: adapter, baseDelayMs: 0 },
    );

    expect(res.provider).toBe('gemini');
    expect(res.data).toEqual({ summary: 'retried ok', count: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(logs.map((l) => l.status)).toEqual(['error', 'ok']);
  });

  it('falls back to Groq when Gemini fails all 3 attempts', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('err1', { status: 503 }))
      .mockResolvedValueOnce(new Response('err2', { status: 503 }))
      .mockResolvedValueOnce(new Response('err3', { status: 503 }))
      .mockResolvedValueOnce(groqOkResponse('{"summary":"groq fallback","count":1}'));
    globalThis.fetch = fetchMock as typeof fetch;

    const { adapter } = createMemoryStorage();
    const res = await run(
      { task: 'correlate', prompt: 'Analyze timeline', schema: outputSchema },
      { storage: adapter, baseDelayMs: 0 },
    );

    expect(res.provider).toBe('groq');
    expect(res.data).toEqual({ summary: 'groq fallback', count: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('repairs invalid JSON output in one repair attempt', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiOkResponse('{bad json'))
      .mockResolvedValueOnce(geminiOkResponse('{"summary":"repaired","count":3}'));
    globalThis.fetch = fetchMock as typeof fetch;

    const { adapter } = createMemoryStorage();
    const res = await run(
      { task: 'correlate', prompt: 'Analyze timeline', schema: outputSchema },
      { storage: adapter, baseDelayMs: 0 },
    );

    expect(res.provider).toBe('gemini');
    expect(res.data).toEqual({ summary: 'repaired', count: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws AI_UNAVAILABLE when all candidates fail', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('down', { status: 500 }));
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(
      run(
        { task: 'correlate', prompt: 'Analyze timeline', schema: outputSchema },
        { baseDelayMs: 0 },
      ),
    ).rejects.toMatchObject({
      code: 'AI_UNAVAILABLE',
    } satisfies Partial<AppError>);
  });

  it('returns cached response on cache hit without calling fetch', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiOkResponse('{"summary":"cached value","count":5}'));
    globalThis.fetch = fetchMock as typeof fetch;

    const { adapter, logs } = createMemoryStorage();
    const input = { task: 'correlate' as const, prompt: 'Same prompt', schema: outputSchema };

    const first = await run(input, { storage: adapter, baseDelayMs: 0 });
    expect(first.cached).toBe(false);

    const second = await run(input, { storage: adapter, baseDelayMs: 0 });
    expect(second.cached).toBe(true);
    expect(second.data).toEqual({ summary: 'cached value', count: 5 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logs[logs.length - 1]?.status).toBe('cached');
  });
});

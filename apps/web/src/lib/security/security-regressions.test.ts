import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import nextConfig from '../../../next.config';
import { route } from '@/lib/api/handler';

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockFunctionsInvoke = vi.fn();
const mockCheckRateLimit = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    functions: { invoke: mockFunctionsInvoke },
  }),
}));

vi.mock('@/lib/api/rate-limit', () => ({
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

vi.mock('@/lib/api/log-request', () => ({
  logRequest: vi.fn().mockResolvedValue(undefined),
  sanitizePathForLog: (u: string) => new URL(u).pathname,
}));

vi.mock('@testlens/ai-gateway', () => ({
  run: vi.fn().mockResolvedValue({ text: JSON.stringify({ text: 'lens screenshot' }) }),
}));

describe('Security regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue(true);
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  });

  it('next.config.ts sets all required security headers', async () => {
    const headerRules = await nextConfig.headers?.();
    expect(headerRules).toBeDefined();
    const rootRule = headerRules?.find((r) => r.source === '/(.*)');
    expect(rootRule).toBeDefined();

    const map = new Map(rootRule?.headers.map((h) => [h.key, h.value]));
    expect(map.get('Content-Security-Policy')).toContain("default-src 'self'");
    expect(map.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(map.get('Strict-Transport-Security')).toContain('max-age=63072000');
    expect(map.get('X-Frame-Options')).toBe('DENY');
    expect(map.get('X-Content-Type-Options')).toBe('nosniff');
    expect(map.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(map.get('Permissions-Policy')).toContain('camera=()');
  });

  it('POST /api/voice/transcribe enforces Origin check and rate limit', async () => {
    const { POST } = await import('@/app/api/voice/transcribe/route');

    // Cross-origin request must be blocked with 403
    const crossOriginReq = new NextRequest('http://localhost:3000/api/voice/transcribe', {
      method: 'POST',
      headers: { origin: 'https://evil.example.com' },
    });
    const crossRes = await POST(crossOriginReq);
    expect(crossRes.status).toBe(403);

    // Rate-limited request must return 429
    mockCheckRateLimit.mockResolvedValueOnce(false);
    const sameOriginReq = new NextRequest('http://localhost:3000/api/voice/transcribe', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
    });
    const limitedRes = await POST(sameOriginReq);
    expect(limitedRes.status).toBe(429);
  });

  it('POST /api/sessions/[id]/analyze enforces rate limit and hides raw internal errors', async () => {
    const { POST } = await import('@/app/api/sessions/[id]/analyze/route');
    const sessionId = '11111111-1111-4111-8111-111111111111';

    mockCheckRateLimit.mockResolvedValueOnce(false);
    const limitedReq = new NextRequest(`http://localhost:3000/api/sessions/${sessionId}/analyze`, {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
    });
    const limitedRes = await POST(limitedReq, {
      params: Promise.resolve({ id: sessionId }),
    });
    expect(limitedRes.status).toBe(429);

    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { id: sessionId }, error: null }),
        }),
      }),
    });
    mockFunctionsInvoke.mockResolvedValueOnce({
      data: null,
      error: { message: 'postgres://secret-internal-dsn failed' },
    });

    const errReq = new NextRequest(`http://localhost:3000/api/sessions/${sessionId}/analyze`, {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
    });
    const errRes = await POST(errReq, {
      params: Promise.resolve({ id: sessionId }),
    });
    expect(errRes.status).toBe(500);
    const body = (await errRes.json()) as { ok: false; error: { message: string } };
    expect(body.error.message).toBe('Failed to start analysis');
    expect(body.error.message).not.toContain('postgres://');
  });

  it('route wrapper rejects oversized request bodies with 413', async () => {
    const handler = route(
      {
        auth: false,
        maxBodyBytes: 64,
        bodySchema: z.object({ text: z.string() }),
      },
      async ({ body }) => body,
    );

    const req = new NextRequest('http://localhost:3000/api/test', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ text: 'a'.repeat(200) }),
    });
    const res = await handler(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(413);
  });
});

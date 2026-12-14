import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { sanitizePathForLog } from './log-request';

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    rpc: mockRpc,
    from: vi.fn(() => ({ insert: vi.fn(async () => ({ error: null })) })),
  })),
}));

import { route } from './handler';

describe('sanitizePathForLog', () => {
  it('strips query strings from URLs', () => {
    expect(sanitizePathForLog('https://example.com/api/sessions?token=secret&q=test')).toBe(
      '/api/sessions',
    );
  });
});

describe('route wrapper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRpc.mockResolvedValue({ data: true, error: null });
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const handler = route({}, async () => ({ ok: true }));
    const res = await handler(new NextRequest('http://localhost/api/sessions'), {
      params: Promise.resolve({}),
    });

    expect(res.status).toBe(401);
    expect(res.headers.get('x-request-id')).toBeTruthy();
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 403 on cross-origin POST', async () => {
    const handler = route({ auth: false }, async () => ({ ok: true }));
    const req = new NextRequest('http://localhost/api/sessions', {
      method: 'POST',
      headers: { origin: 'https://evil.example.com' },
    });
    const res = await handler(req, { params: Promise.resolve({}) });

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error.code).toBe('FORBIDDEN');
  });

  it('returns 422 on Zod validation error', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: () => ({
              returns: async () => ({ data: [{ org_id: 'o1', role: 'tester' }], error: null }),
            }),
          }),
        }),
      }),
    });

    const handler = route(
      { bodySchema: z.object({ title: z.string().min(3) }) },
      async ({ body }) => body,
    );

    const req = new NextRequest('http://localhost/api/sessions', {
      method: 'POST',
      headers: { origin: 'http://localhost', 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'a' }),
    });
    const res = await handler(req, { params: Promise.resolve({}) });

    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 429 when rate limit is exceeded', async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });

    const handler = route(
      {
        auth: false,
        rateLimit: { keyPrefix: 'test', max: 5, windowSec: 60 },
        skipOriginCheck: true,
      },
      async () => ({ ok: true }),
    );

    const res = await handler(
      new NextRequest('http://localhost/api/telemetry/error', { method: 'POST' }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(429);
    const json = await res.json();
    expect(json.error.code).toBe('RATE_LIMITED');
  });
});

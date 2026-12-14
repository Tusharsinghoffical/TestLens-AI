import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockCreateSignedUrl = vi.fn();
const mockAdminRemove = vi.fn();
const mockAdminInsert = vi.fn();
const mockAdminRpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    storage: {
      from: vi.fn(() => ({
        createSignedUrl: mockCreateSignedUrl,
      })),
    },
  })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({
    rpc: mockAdminRpc,
    from: vi.fn(() => ({ insert: mockAdminInsert })),
    storage: {
      from: vi.fn(() => ({
        remove: mockAdminRemove,
      })),
    },
  })),
}));

import { GET as getAdminUsage } from './admin/usage/route';
import { PATCH as patchIssue } from './issues/[id]/route';
import { POST as postAsset } from './sessions/[id]/assets/route';
import { DELETE as deleteSession } from './sessions/[id]/route';
import { GET as getSignedUrl } from './sessions/[id]/signed-url/route';
import { POST as postSession } from './sessions/route';
import { POST as postTelemetry } from './telemetry/error/route';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';
const ASSET_ID = '44444444-4444-4444-8444-444444444444';
const ISSUE_ID = '55555555-5555-4555-8555-555555555555';

function membershipChain(role: 'admin' | 'tester') {
  return {
    select: () => ({
      eq: () => ({
        order: () => ({
          limit: () => ({
            returns: async () => ({ data: [{ org_id: ORG_ID, role }], error: null }),
          }),
        }),
      }),
    }),
  };
}

describe('API routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: USER_ID } }, error: null });
    mockAdminRpc.mockResolvedValue({ data: true, error: null });
    mockAdminInsert.mockResolvedValue({ error: null });
    mockAdminRemove.mockResolvedValue({ data: [], error: null });
  });

  it('POST /api/sessions creates a session when valid', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'memberships') return membershipChain('tester');
      if (table === 'organizations') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { retention_days: 30, analysis_mode: 'standard' },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        insert: () => ({
          select: () => ({
            single: async () => ({ data: { id: SESSION_ID, status: 'created' }, error: null }),
          }),
        }),
      };
    });

    const req = new NextRequest('http://localhost/api/sessions', {
      method: 'POST',
      headers: { origin: 'http://localhost', 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Checkout bug',
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        consentConfirmed: true,
      }),
    });

    const res = await postSession(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true, data: { id: SESSION_ID, status: 'created' } });
  });

  it('GET /api/admin/usage blocks testers with 403 and allows admins', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'memberships') return membershipChain('tester');
      return {};
    });

    const testerRes = await getAdminUsage(new NextRequest('http://localhost/api/admin/usage'), {
      params: Promise.resolve({}),
    });
    expect(testerRes.status).toBe(403);

    mockFrom.mockImplementation((table: string) => {
      if (table === 'memberships') return membershipChain('admin');
      if (table === 'ai_cost_daily') {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  returns: async () => ({
                    data: [{ day: '2026-12-14', calls: 3, error_count: 0 }],
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () => ({
                returns: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        }),
      };
    });

    const adminRes = await getAdminUsage(new NextRequest('http://localhost/api/admin/usage'), {
      params: Promise.resolve({}),
    });
    expect(adminRes.status).toBe(200);
    const json = await adminRes.json();
    expect(json.ok).toBe(true);
    expect(json.data.daily).toHaveLength(1);
  });

  it('GET /api/sessions/[id]/signed-url returns 5-min signed URL', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'memberships') return membershipChain('tester');
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: ASSET_ID,
                  session_id: SESSION_ID,
                  kind: 'screenshot',
                  storage_path: `${ORG_ID}/${SESSION_ID}/screenshot/shot.png`,
                },
                error: null,
              }),
            }),
          }),
        }),
      };
    });
    mockCreateSignedUrl.mockResolvedValue({
      data: { signedUrl: 'https://storage.local/signed' },
      error: null,
    });

    const res = await getSignedUrl(
      new NextRequest(`http://localhost/api/sessions/${SESSION_ID}/signed-url?assetId=${ASSET_ID}`),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({ signedUrl: 'https://storage.local/signed', expiresInSec: 300 });
  });

  it('DELETE /api/sessions/[id] deletes storage objects and logs audit', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'memberships') return membershipChain('tester');
      if (table === 'sessions') {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: { id: SESSION_ID, org_id: ORG_ID, title: 'Bug session' },
                error: null,
              }),
            }),
          }),
          delete: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      if (table === 'session_assets') {
        return {
          select: () => ({
            eq: () => ({
              returns: async () => ({
                data: [
                  { kind: 'screenshot', storage_path: `${ORG_ID}/${SESSION_ID}/screenshot/a.png` },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    });

    const res = await deleteSession(
      new NextRequest(`http://localhost/api/sessions/${SESSION_ID}`, {
        method: 'DELETE',
        headers: { origin: 'http://localhost' },
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );

    expect(res.status).toBe(200);
    expect(mockAdminRemove).toHaveBeenCalledTimes(1);
    expect(mockAdminInsert).toHaveBeenCalled();
  });

  it('POST /api/sessions/[id]/assets and PATCH /api/issues/[id] succeed', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'memberships') return membershipChain('tester');
      if (table === 'sessions') {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({ data: { id: SESSION_ID, org_id: ORG_ID }, error: null }),
            }),
          }),
        };
      }
      if (table === 'session_assets') {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: ASSET_ID }, error: null }),
            }),
          }),
        };
      }
      return {
        update: () => ({
          eq: () => ({
            select: () => ({
              single: async () => ({ data: { id: ISSUE_ID, status: 'confirmed' }, error: null }),
            }),
          }),
        }),
      };
    });

    const assetRes = await postAsset(
      new NextRequest(`http://localhost/api/sessions/${SESSION_ID}/assets`, {
        method: 'POST',
        headers: { origin: 'http://localhost', 'content-type': 'application/json' },
        body: JSON.stringify({
          kind: 'screenshot',
          storagePath: `${ORG_ID}/${SESSION_ID}/screenshot/s1.png`,
        }),
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );
    expect(assetRes.status).toBe(200);

    const issueRes = await patchIssue(
      new NextRequest(`http://localhost/api/issues/${ISSUE_ID}`, {
        method: 'PATCH',
        headers: { origin: 'http://localhost', 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'confirmed' }),
      }),
      { params: Promise.resolve({ id: ISSUE_ID }) },
    );
    expect(issueRes.status).toBe(200);
  });

  it('POST /api/telemetry/error enforces rate limit', async () => {
    mockAdminRpc.mockResolvedValue({ data: false, error: null });

    const res = await postTelemetry(
      new NextRequest('http://localhost/api/telemetry/error', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source: 'desktop', message: 'Unhandled error' }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(429);
  });
});

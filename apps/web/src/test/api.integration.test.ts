import { describe, expect, it } from 'vitest';
import { api, signInAs } from './integration-helpers';

const RUN_LOCAL = process.env['RUN_LOCAL_INTEGRATION'] === '1';

describe.skipIf(!RUN_LOCAL)('Local Supabase API integration tests', () => {
  it('rejects unauthenticated requests and enforces validation', async () => {
    const unauth = await api<{ ok: boolean }>('/api/sessions');
    expect(unauth.status).toBe(401);

    const tester = await signInAs('tester');
    const invalid = await api<{ ok: boolean }>('/api/sessions', {
      method: 'POST',
      token: tester.accessToken,
      body: {
        title: 'Bad session',
        meetingUrl: 'https://evil.example.com/room',
        consentConfirmed: false,
      },
    });
    expect(invalid.status).toBe(422);
  });

  it('enforces RBAC on /api/admin/usage', async () => {
    const tester = await signInAs('tester');
    const testerRes = await api<{ ok: boolean }>('/api/admin/usage', {
      token: tester.accessToken,
    });
    expect(testerRes.status).toBe(403);

    const admin = await signInAs('admin');
    const adminRes = await api<{ ok: boolean }>('/api/admin/usage', {
      token: admin.accessToken,
    });
    expect(adminRes.status).toBe(200);
  });

  it('creates session, returns signed URL, triggers idempotent analysis, and deletes cleanly', async () => {
    const tester = await signInAs('tester');

    const created = await api<{ ok: boolean; data: { id: string } }>('/api/sessions', {
      method: 'POST',
      token: tester.accessToken,
      body: {
        title: 'Integration Test Session',
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        consentConfirmed: true,
      },
    });
    expect(created.status).toBe(200);
    const sessionId = created.json.data.id;

    const signed = await api<{ ok: boolean; data: { url: string } }>(
      `/api/sessions/${sessionId}/signed-url?bucket=recordings&path=missing.mp4`,
      { token: tester.accessToken },
    );
    expect([200, 404]).toContain(signed.status);

    const analyze1 = await api<{ ok: boolean }>(`/api/sessions/${sessionId}/analyze`, {
      method: 'POST',
      token: tester.accessToken,
    });
    const analyze2 = await api<{ ok: boolean }>(`/api/sessions/${sessionId}/analyze`, {
      method: 'POST',
      token: tester.accessToken,
    });
    expect(analyze1.status).toBe(analyze2.status);

    const deleted = await api<{ ok: boolean }>(`/api/sessions/${sessionId}`, {
      method: 'DELETE',
      token: tester.accessToken,
    });
    expect(deleted.status).toBe(200);
  });

  it('enforces rate limiting on /api/telemetry/error', async () => {
    const tester = await signInAs('tester');
    let saw429 = false;
    for (let i = 0; i < 8; i += 1) {
      const res = await api('/api/telemetry/error', {
        method: 'POST',
        token: tester.accessToken,
        body: { message: `Integration error ${i}` },
      });
      if (res.status === 429) {
        saw429 = true;
        break;
      }
    }
    expect(saw429).toBe(true);
  });
});

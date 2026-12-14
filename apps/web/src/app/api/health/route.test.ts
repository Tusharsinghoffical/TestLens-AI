import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { GET } from './route';

describe('GET /api/health', () => {
  it('returns ok: true with version and commitSha', async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toMatchObject({
      ok: true,
      version: expect.any(String),
      commitSha: expect.any(String),
    });
  });
});

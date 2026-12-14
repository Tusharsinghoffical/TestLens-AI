import { describe, expect, it } from 'vitest';
import { GET } from './route';

describe('GET /api/docs', () => {
  it('returns an OpenAPI 3.0.3 document generated from Zod schemas', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      openapi: string;
      info: { title: string };
      paths: Record<string, unknown>;
    };
    expect(doc.openapi).toBe('3.0.3');
    expect(doc.info.title).toBe('TestLens AI API');
    expect(doc.paths['/api/sessions']).toBeDefined();
    expect(doc.paths['/api/sessions/{id}/analyze']).toBeDefined();
  });
});

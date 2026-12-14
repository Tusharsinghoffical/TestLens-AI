import { describe, expect, it } from 'vitest';
import type { ReportRow, SessionRow } from '@testlens/shared';
import { buildReportMarkdown, renderReportPdf } from './export';

const MOCK_SESSION: SessionRow = {
  id: '11111111-1111-4111-8111-111111111111',
  org_id: '22222222-2222-4222-8222-222222222222',
  project_id: null,
  user_id: '33333333-3333-4333-8333-333333333333',
  title: 'Checkout Flow QA',
  meeting_url: 'https://meet.google.com/abc-defg-hij',
  platform: 'google_meet',
  status: 'completed',
  consent_confirmed: true,
  started_at: '2026-12-14T10:00:00Z',
  ended_at: '2026-12-14T10:05:00Z',
  duration_sec: 300,
  delete_after: null,
  created_at: '2026-12-14T10:00:00Z',
  updated_at: '2026-12-14T10:05:00Z',
};

const MOCK_REPORT: ReportRow = {
  id: '44444444-4444-4444-8444-444444444444',
  session_id: MOCK_SESSION.id,
  org_id: MOCK_SESSION.org_id,
  summary: '1 critical checkout error detected.',
  technical_analysis: 'POST /api/checkout returned 500.',
  recommendations: 'Validate Stripe webhook secret.',
  markdown: '# Report',
  pdf_storage_path: null,
  created_at: '2026-12-14T10:05:00Z',
  updated_at: '2026-12-14T10:05:00Z',
};

describe('report export', () => {
  it('renders all 8 required Markdown sections with timestamps', () => {
    const md = buildReportMarkdown({
      session: MOCK_SESSION,
      report: MOCK_REPORT,
      issues: [],
      assets: [],
      segments: [],
    });

    expect(md).toContain('## 1. Issue Summary');
    expect(md).toContain('## 2. Bug and Error Detection');
    expect(md).toContain('## 3. Screenshot References');
    expect(md).toContain('## 4. Video References');
    expect(md).toContain('## 5. Audio References');
    expect(md).toContain('## 6. Detailed Technical Analysis');
    expect(md).toContain('## 7. Problem Explanations');
    expect(md).toContain('## 8. Suggested Solutions');
    expect(md).toContain('00:05:00');
  });

  it('renders a valid PDF byte stream with pdf-lib', async () => {
    const bytes = await renderReportPdf(
      {
        session: MOCK_SESSION,
        report: MOCK_REPORT,
        issues: [],
        assets: [],
        segments: [],
      },
      [],
    );

    expect(bytes.byteLength).toBeGreaterThan(500);
    // %PDF- header
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
  });
});

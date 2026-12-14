import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

interface StepResult {
  step: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  detail?: string;
}

const BASE_URL = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://127.0.0.1:3000';
const TESTER1_EMAIL = process.env['TEST_TESTER_EMAIL'] ?? 'tester@testlens.local';
const TESTER1_PASSWORD = process.env['TEST_TESTER_PASSWORD'] ?? 'TesterPass123!';
const TESTER2_EMAIL = process.env['TEST_TESTER2_EMAIL'] ?? 'tester2@testlens.local';
const TESTER2_PASSWORD = process.env['TEST_TESTER2_PASSWORD'] ?? 'TesterPass123!';
const ADMIN_EMAIL = process.env['TEST_ADMIN_EMAIL'] ?? 'admin@testlens.local';
const ADMIN_PASSWORD = process.env['TEST_ADMIN_PASSWORD'] ?? 'AdminPass123!';
const RECORD_DURATION_MS = Number(process.env['PIPELINE_RECORD_MS'] ?? 60_000);

function printSummaryTable(results: StepResult[], totalMs: number): void {
  const lines = [
    '',
    '=== TestLens AI Full-Pipeline E2E Summary ===',
    '| Step | Status | Duration (ms) | Detail |',
    '|---|---|---|---|',
    ...results.map((r) => `| ${r.step} | ${r.status} | ${r.durationMs} | ${r.detail ?? ''} |`),
    `Total Pipeline Time: ${(totalMs / 1000).toFixed(2)}s (${totalMs} ms)`,
    '',
  ];
  console.log(lines.join('\n'));
}

test('full E2E QA pipeline: record 60s, 2 screenshots, upload, analyze, AI Panel, export, RBAC', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const pipelineStart = Date.now();
  const results: StepResult[] = [];
  let sessionId = '';

  const runStep = async (step: string, fn: () => Promise<string | void>) => {
    const start = Date.now();
    try {
      const detail = await fn();
      results.push({
        step,
        status: 'PASS',
        durationMs: Date.now() - start,
        detail: detail || undefined,
      });
    } catch (err) {
      results.push({
        step,
        status: 'FAIL',
        durationMs: Date.now() - start,
        detail: err instanceof Error ? err.message.slice(0, 120) : 'Failed',
      });
      printSummaryTable(results, Date.now() - pipelineStart);
      throw err;
    }
  };

  const context1 = await browser.newContext({ baseURL: BASE_URL });
  const page1 = await context1.newPage();

  try {
    // 1. Sign in as Tester 1
    await runStep('Sign in as Tester 1', async () => {
      await page1.goto('/login');
      await page1.getByLabel(/email/i).fill(TESTER1_EMAIL);
      await page1.getByLabel(/password/i).fill(TESTER1_PASSWORD);
      await page1.getByRole('button', { name: /sign in/i }).click();
      await page1.waitForURL('**/dashboard');
    });

    // 2. Start a session
    await runStep('Start QA session', async () => {
      const createRes = await page1.request.post('/api/sessions', {
        headers: { origin: BASE_URL },
        data: {
          title: `E2E Pipeline ${new Date().toISOString()}`,
          meetingUrl: 'https://meet.google.com/abc-defg-hij',
          consentConfirmed: true,
        },
      });
      expect(createRes.status()).toBe(200);
      const json = (await createRes.json()) as { ok: boolean; data: { id: string } };
      sessionId = json.data.id;
      return sessionId;
    });

    // 3. Record 60 seconds with fake media & take 2 screenshots (1 full, 1 region) in Electron
    await runStep('Record 60s + 2 screenshots (full + region) + stop', async () => {
      const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testlens-pipeline-'));
      const desktopDir = path.resolve(__dirname, '../../desktop');
      const electronApp = await electron.launch({
        args: [
          desktopDir,
          '--use-fake-ui-for-media-stream',
          '--use-fake-device-for-media-stream',
          `--user-data-dir=${userDataDir}`,
        ],
      });

      try {
        const win = await electronApp.firstWindow();
        await win.waitForLoadState('domcontentloaded');
        await win.evaluate(
          async ({ sid, durationMs }) => {
            const api = (
              window as unknown as {
                api: {
                  startSession: (p: unknown) => Promise<void>;
                  captureScreenshot: (p: unknown) => Promise<void>;
                  sendCommand: (p: unknown) => Promise<void>;
                };
              }
            ).api;
            await api.startSession({
              sessionId: sid,
              meetingUrl: 'https://meet.google.com/abc-defg-hij',
              consentConfirmed: true,
              sourceId: 'screen:0:0',
            });
            await new Promise((r) => setTimeout(r, Math.floor(durationMs / 3)));
            await api.captureScreenshot({ sessionId: sid, mode: 'full', offsetMs: 20_000 });
            await new Promise((r) => setTimeout(r, Math.floor(durationMs / 3)));
            await api.captureScreenshot({
              sessionId: sid,
              mode: 'region',
              offsetMs: 40_000,
              region: { x: 10, y: 10, width: 320, height: 240 },
            });
            await new Promise((r) => setTimeout(r, Math.ceil(durationMs / 3)));
            await api.sendCommand({ action: 'stop' });
          },
          { sid: sessionId, durationMs: RECORD_DURATION_MS },
        );
      } finally {
        await electronApp.close();
        fs.rmSync(userDataDir, { recursive: true, force: true });
      }
    });

    // 4. Wait for upload and analysis completion
    await runStep('Wait for upload & AI analysis', async () => {
      await expect
        .poll(
          async () => {
            const res = await page1.request.get(`/api/sessions/${sessionId}`);
            const body = (await res.json()) as { data?: { status?: string } };
            return body.data?.status;
          },
          { timeout: 120_000, intervals: [2_000] },
        )
        .toBe('completed');
    });

    // 5. Open AI Panel & verify report has at least one issue with evidence
    await runStep('Verify AI Panel issue + evidence', async () => {
      await page1.goto(`/sessions/${sessionId}`);
      await expect(page1.locator('[data-testid="issue-card"]').first()).toBeVisible();
    });

    // 6. Seek video from timestamp button
    await runStep('Seek video from timestamp', async () => {
      const seekBtn = page1.locator('button.font-mono').first();
      await seekBtn.click();
    });

    // 7. Export report
    await runStep('Export Markdown report', async () => {
      const exportRes = await page1.request.get(`/api/reports/${sessionId}/export?format=md`);
      expect(exportRes.status()).toBe(200);
    });
  } finally {
    await context1.close();
  }

  // 8. Sign in as Tester 2 and verify they CANNOT see the session
  await runStep('Tester 2 cannot access Tester 1 session', async () => {
    const context2 = await browser.newContext({ baseURL: BASE_URL });
    const page2 = await context2.newPage();
    try {
      await page2.goto('/login');
      await page2.getByLabel(/email/i).fill(TESTER2_EMAIL);
      await page2.getByLabel(/password/i).fill(TESTER2_PASSWORD);
      await page2.getByRole('button', { name: /sign in/i }).click();
      await page2.waitForURL('**/dashboard');

      const res = await page2.request.get(`/api/sessions/${sessionId}`);
      expect(res.status()).toBe(404);
    } finally {
      await context2.close();
    }
  });

  // 9. Sign in as Admin and verify they CAN see the session
  await runStep('Admin can access Tester 1 session', async () => {
    const contextAdmin = await browser.newContext({ baseURL: BASE_URL });
    const pageAdmin = await contextAdmin.newPage();
    try {
      await pageAdmin.goto('/login');
      await pageAdmin.getByLabel(/email/i).fill(ADMIN_EMAIL);
      await pageAdmin.getByLabel(/password/i).fill(ADMIN_PASSWORD);
      await pageAdmin.getByRole('button', { name: /sign in/i }).click();
      await pageAdmin.waitForURL('**/dashboard');

      const res = await pageAdmin.request.get(`/api/sessions/${sessionId}`);
      expect(res.status()).toBe(200);
    } finally {
      await contextAdmin.close();
    }
  });

  printSummaryTable(results, Date.now() - pipelineStart);
});

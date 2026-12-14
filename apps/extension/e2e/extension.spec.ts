import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

const RUN_EXTENSION_E2E = process.env['RUN_EXTENSION_E2E'] === '1';

test.describe('Chrome MV3 Extension E2E', () => {
  test.skip(!RUN_EXTENSION_E2E, 'Set RUN_EXTENSION_E2E=1 with built apps/extension/dist to run');

  test('loads unpacked extension and injects Shadow-DOM widget on mock meeting page', async () => {
    const extensionPath = path.resolve(__dirname, '../dist');
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testlens-ext-e2e-'));

    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });

    try {
      const page = await context.newPage();
      await page.route('https://meet.google.com/mock-qa-room', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html><body><h1>Mock Google Meet</h1></body></html>',
        });
      });

      await page.goto('https://meet.google.com/mock-qa-room');
      const widget = page.locator('#testlens-ext-root');
      await expect(widget).toBeAttached();
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});

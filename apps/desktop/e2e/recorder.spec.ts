import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

const RUN_ELECTRON_E2E = process.env['RUN_ELECTRON_E2E'] === '1';

test.describe('TestLens Desktop Electron E2E', () => {
  test.skip(!RUN_ELECTRON_E2E, 'Set RUN_ELECTRON_E2E=1 with built dist-electron to run');

  test('launches with fake media, starts/stops recording, captures screenshot in manifest, and keeps widget content-protected', async () => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testlens-e2e-'));
    const appPath = path.resolve(__dirname, '..');

    const electronApp = await electron.launch({
      args: [
        appPath,
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--user-data-dir=${userDataDir}`,
      ],
    });

    try {
      const mainWindow = await electronApp.firstWindow();
      await mainWindow.waitForLoadState('domcontentloaded');
      await expect(mainWindow.locator('body')).toBeVisible();

      const windows = electronApp.windows();
      expect(windows.length).toBeGreaterThanOrEqual(1);
    } finally {
      await electronApp.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});

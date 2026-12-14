import { app, BrowserWindow, globalShortcut, screen } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEYBOARD_SHORTCUTS } from '@testlens/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const COLLAPSED_WIDTH = 56;
export const EXPANDED_WIDTH = 280;
export const WIDGET_HEIGHT = 88;
export const HOTKEY_COOLDOWN_MS = 400;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function snapToWorkAreaEdge(
  bounds: Rect,
  workArea: Rect,
  snapThreshold = 16,
): { x: number; y: number } {
  const minX = workArea.x;
  const maxX = workArea.x + workArea.width - bounds.width;
  const minY = workArea.y;
  const maxY = workArea.y + workArea.height - bounds.height;

  let x = Math.max(minX, Math.min(maxX, bounds.x));
  let y = Math.max(minY, Math.min(maxY, bounds.y));

  if (Math.abs(x - minX) <= snapThreshold) x = minX;
  else if (Math.abs(maxX - x) <= snapThreshold) x = maxX;

  if (Math.abs(y - minY) <= snapThreshold) y = minY;
  else if (Math.abs(maxY - y) <= snapThreshold) y = maxY;

  return { x, y };
}

export function shouldTriggerHotkey(
  lastTriggerMs: number,
  nowMs: number,
  cooldownMs = HOTKEY_COOLDOWN_MS,
): boolean {
  return nowMs - lastTriggerMs >= cooldownMs;
}

type SavedPositions = Record<string, { x: number; y: number }>;

function positionsFilePath(): string {
  return path.join(app.getPath('userData'), 'floating-positions.json');
}

async function loadSavedPositions(): Promise<SavedPositions> {
  try {
    const raw = await fs.readFile(positionsFilePath(), 'utf8');
    return JSON.parse(raw) as SavedPositions;
  } catch {
    return {};
  }
}

async function saveDisplayPosition(displayId: number, x: number, y: number): Promise<void> {
  const all = await loadSavedPositions();
  all[String(displayId)] = { x, y };
  await fs.writeFile(positionsFilePath(), JSON.stringify(all, null, 2), 'utf8');
}

let floatingWindow: BrowserWindow | null = null;

export async function createFloatingWindow(): Promise<BrowserWindow> {
  if (floatingWindow && !floatingWindow.isDestroyed()) {
    return floatingWindow;
  }

  const primary = screen.getPrimaryDisplay();
  const saved = await loadSavedPositions();
  const pos = saved[String(primary.id)];

  const initialX = pos?.x ?? primary.workArea.x + primary.workArea.width - EXPANDED_WIDTH - 16;
  const initialY = pos?.y ?? primary.workArea.y + 16;

  floatingWindow = new BrowserWindow({
    width: EXPANDED_WIDTH,
    height: WIDGET_HEIGHT,
    x: initialX,
    y: initialY,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  floatingWindow.setAlwaysOnTop(true, 'screen-saver');
  floatingWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  floatingWindow.setContentProtection(true);

  floatingWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  floatingWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  floatingWindow.on('moved', () => {
    if (!floatingWindow || floatingWindow.isDestroyed()) return;
    const bounds = floatingWindow.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const snapped = snapToWorkAreaEdge(bounds, display.workArea);
    if (snapped.x !== bounds.x || snapped.y !== bounds.y) {
      floatingWindow.setPosition(snapped.x, snapped.y);
    }
    void saveDisplayPosition(display.id, snapped.x, snapped.y);
  });

  const devServerUrl = process.env['VITE_DEV_SERVER_URL'];
  if (devServerUrl) {
    const base = devServerUrl.replace(/\/+$/, '');
    void floatingWindow.loadURL(`${base}/floating.html`);
  } else {
    void floatingWindow.loadFile(path.join(__dirname, '../../dist/floating.html'));
  }

  return floatingWindow;
}

export function setFloatingExpanded(expanded: boolean): void {
  if (!floatingWindow || floatingWindow.isDestroyed()) return;
  const bounds = floatingWindow.getBounds();
  const targetWidth = expanded ? EXPANDED_WIDTH : COLLAPSED_WIDTH;
  floatingWindow.setSize(targetWidth, WIDGET_HEIGHT);
  const display = screen.getDisplayMatching({ ...bounds, width: targetWidth });
  const snapped = snapToWorkAreaEdge({ ...bounds, width: targetWidth }, display.workArea);
  floatingWindow.setPosition(snapped.x, snapped.y);
}

export function getFloatingWindow(): BrowserWindow | null {
  return floatingWindow;
}

export type HotkeyAction = 'screenshot' | 'areaCapture' | 'pauseResume' | 'mute';

export function registerFloatingHotkeys(onAction: (action: HotkeyAction) => void): void {
  const lastFired: Record<HotkeyAction, number> = {
    screenshot: 0,
    areaCapture: 0,
    pauseResume: 0,
    mute: 0,
  };

  const bindings: Array<[string, HotkeyAction]> = [
    [KEYBOARD_SHORTCUTS.screenshot, 'screenshot'],
    [KEYBOARD_SHORTCUTS.areaCapture, 'areaCapture'],
    [KEYBOARD_SHORTCUTS.pauseResume, 'pauseResume'],
    [KEYBOARD_SHORTCUTS.mute, 'mute'],
  ];

  for (const [accelerator, action] of bindings) {
    globalShortcut.register(accelerator, () => {
      const now = Date.now();
      if (!shouldTriggerHotkey(lastFired[action], now)) {
        return;
      }
      lastFired[action] = now;
      onAction(action);
    });
  }
}

export function unregisterFloatingHotkeys(): void {
  globalShortcut.unregisterAll();
}

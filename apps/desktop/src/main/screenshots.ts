import {
  app,
  BrowserWindow,
  desktopCapturer,
  nativeImage,
  screen,
  type NativeImage,
} from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getFloatingWindow } from './floating';
import { appendSessionMarker, getSessionDir } from './recorder';
import {
  applyPixelBlurRegions,
  globalPointToDisplayLocalRect,
  toPhysicalCropRect,
  type LogicalRect,
} from './screenshot-math';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface ScreenshotResult {
  pngPath: string;
  thumbPath: string;
  offsetMs: number;
  region?: LogicalRect;
  label: string;
}

const uploadQueue: ScreenshotResult[] = [];
let overlayWindow: BrowserWindow | null = null;

export function getQueuedScreenshotUploads(): readonly ScreenshotResult[] {
  return uploadQueue;
}

async function captureDisplayImage(displayId: number): Promise<NativeImage> {
  const displays = screen.getAllDisplays();
  const display = displays.find((d) => d.id === displayId) ?? screen.getPrimaryDisplay();

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.max(1, Math.round(display.size.width * display.scaleFactor)),
      height: Math.max(1, Math.round(display.size.height * display.scaleFactor)),
    },
  });

  const matched = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
  if (!matched) {
    throw new Error('No screen capture source available');
  }
  return matched.thumbnail;
}

function maybeBlurImage(image: NativeImage, blurRegions: LogicalRect[]): NativeImage {
  if (blurRegions.length === 0) return image;
  const size = image.getSize();
  const bitmap = image.toBitmap();
  const blurred = applyPixelBlurRegions(bitmap, size.width, size.height, blurRegions);
  return nativeImage.createFromBitmap(Buffer.from(blurred), {
    width: size.width,
    height: size.height,
  });
}

async function persistScreenshot(
  sessionId: string,
  image: NativeImage,
  offsetMs: number,
  label: string,
  region?: LogicalRect,
): Promise<ScreenshotResult> {
  const baseDir = app.getPath('userData');
  const shotsDir = path.join(getSessionDir(baseDir, sessionId), 'screenshots');
  await fs.mkdir(shotsDir, { recursive: true });

  const stamp = `${Date.now()}-${Math.round(offsetMs)}`;
  const pngPath = path.join(shotsDir, `${stamp}.png`);
  const thumbPath = path.join(shotsDir, `${stamp}.thumb.jpg`);

  await fs.writeFile(pngPath, image.toPNG());
  const thumb = image.resize({ width: 400 });
  await fs.writeFile(thumbPath, thumb.toJPEG(80));

  await appendSessionMarker(baseDir, sessionId, {
    offsetMs,
    kind: 'screenshot',
    label,
    path: pngPath,
  });

  const result: ScreenshotResult = { pngPath, thumbPath, offsetMs, region, label };
  uploadQueue.push(result);
  getFloatingWindow()?.webContents.send('floating:flash');
  return result;
}

export async function captureFullScreenshot(
  sessionId: string,
  offsetMs: number,
  label = 'Full screenshot',
): Promise<ScreenshotResult> {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const image = await captureDisplayImage(display.id);
  return persistScreenshot(sessionId, image, offsetMs, label);
}

export async function captureFocusScreenshot(
  sessionId: string,
  offsetMs: number,
  label = 'Mouse focus capture',
): Promise<ScreenshotResult> {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const full = await captureDisplayImage(display.id);
  const localRect = globalPointToDisplayLocalRect(cursor, { width: 400, height: 300 }, display);
  const cropRect = toPhysicalCropRect(localRect, display);
  const cropped = full.crop(cropRect);
  return persistScreenshot(sessionId, cropped, offsetMs, label, localRect);
}

export async function captureRegionScreenshot(
  sessionId: string,
  offsetMs: number,
  selection: LogicalRect,
  blurRegions: LogicalRect[] = [],
  label = 'Region capture',
): Promise<ScreenshotResult> {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const full = await captureDisplayImage(display.id);
  const cropRect = toPhysicalCropRect(selection, display);
  const cropped = full.crop(cropRect);
  const scaledBlurs = blurRegions.map((b) => toPhysicalCropRect(b, display));
  const finalImg = maybeBlurImage(cropped, scaledBlurs);
  return persistScreenshot(sessionId, finalImg, offsetMs, label, selection);
}

export function openCaptureOverlay(
  mode: 'region' | 'focus',
  sessionId: string,
  offsetMs: number,
): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.close();
  }

  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);

  overlayWindow = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setContentProtection(true);
  overlayWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  overlayWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  const query = new URLSearchParams({
    mode,
    sessionId,
    offsetMs: String(offsetMs),
  });

  const devServerUrl = process.env['VITE_DEV_SERVER_URL'];
  if (devServerUrl) {
    const base = devServerUrl.replace(/\/+$/, '');
    void overlayWindow.loadURL(`${base}/overlay.html?${query.toString()}`);
  } else {
    void overlayWindow.loadFile(path.join(__dirname, '../../dist/overlay.html'), {
      search: query.toString(),
    });
  }
}

export function closeCaptureOverlay(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.close();
  }
  overlayWindow = null;
}

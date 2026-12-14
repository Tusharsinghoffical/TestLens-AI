import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  session,
} from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRemoteSession, fetchProjects, fetchRemoteSession } from './api';
import {
  getAccessToken,
  getAuthStatus,
  getWebUrl,
  handleAuthCallback,
  signOutDesktop,
  startDesktopSignIn,
} from './auth';
import {
  createFloatingWindow,
  getFloatingWindow,
  registerFloatingHotkeys,
  setFloatingExpanded,
  unregisterFloatingHotkeys,
} from './floating';
import {
  desktopStartRequestSchema,
  ipcCommandSchema,
  parseDeepLinkUrl,
  validateIpcPayload,
} from './ipc';
import {
  appendSessionChunk,
  appendSessionMarker,
  discardSessionDir,
  findUnfinishedSessions,
  initSessionManifest,
  supportsSystemAudioLoopback,
  updateManifestStatus,
} from './recorder';
import {
  captureFocusScreenshot,
  captureFullScreenshot,
  captureRegionScreenshot,
  closeCaptureOverlay,
  openCaptureOverlay,
} from './screenshots';
import { desktopStore } from './store';
import { openSafeExternalUrl } from './security';
import { runStopAndUploadFlow } from './stop-flow';
import {
  flushTelemetryQueue,
  isTelemetryEnabled,
  reportDesktopError,
  setTelemetryEnabled,
} from './telemetry';
import { parseVoiceCommand } from './voice-parser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;
let recorderWindow: BrowserWindow | null = null;
let pickedSourceId: string | null = null;

const voiceState = {
  enabled: true,
  deviceId: '',
  recentPhrases: [] as string[],
  fallbackActive: false,
  lastCommandAtMs: 0,
  awaitingStopConfirm: false,
};

async function processRecognizedPhrase(
  sessionId: string,
  phrase: string,
  offsetMs: number,
): Promise<void> {
  voiceState.recentPhrases = [phrase, ...voiceState.recentPhrases].slice(0, 15);
  mainWindow?.webContents.send('voice:phrases', voiceState.recentPhrases);

  const now = Date.now();
  const cmd = parseVoiceCommand(phrase, {
    lastCommandAtMs: voiceState.lastCommandAtMs,
    nowMs: now,
    awaitingStopConfirm: voiceState.awaitingStopConfirm,
  });
  if (!cmd) return;

  voiceState.lastCommandAtMs = now;
  await appendSessionMarker(app.getPath('userData'), sessionId, {
    offsetMs,
    kind: 'voice',
    label: `voice:${cmd}`,
  });

  switch (cmd) {
    case 'screenshot':
      await captureFullScreenshot(sessionId, offsetMs, 'voice:screenshot');
      break;
    case 'capture_area':
      openCaptureOverlay('region', sessionId, offsetMs);
      break;
    case 'mark_bug':
      await captureFullScreenshot(sessionId, offsetMs, 'voice:mark_bug');
      break;
    case 'pause':
      if (desktopStore.canTransition('paused')) {
        recorderWindow?.webContents.send('recorder:control', { action: 'pause', sessionId });
        desktopStore.transition('paused');
      }
      break;
    case 'resume':
      if (desktopStore.canTransition('recording')) {
        recorderWindow?.webContents.send('recorder:control', { action: 'resume', sessionId });
        desktopStore.transition('recording');
      }
      break;
    case 'mute':
    case 'unmute':
      recorderWindow?.webContents.send('recorder:control', { action: cmd, sessionId });
      break;
    case 'stop_session':
      voiceState.awaitingStopConfirm = true;
      setTimeout(() => {
        voiceState.awaitingStopConfirm = false;
      }, 6_000);
      break;
    case 'confirm':
      voiceState.awaitingStopConfirm = false;
      if (desktopStore.canTransition('stopping')) {
        recorderWindow?.webContents.send('recorder:control', { action: 'stop', sessionId });
        await updateManifestStatus(app.getPath('userData'), sessionId, 'uploading');
        desktopStore.transition('stopping');
      }
      break;
  }
}

function isAllowedAppOrigin(targetUrl: string): boolean {
  const devServerUrl = process.env['VITE_DEV_SERVER_URL'];
  if (devServerUrl) {
    try {
      return new URL(targetUrl).origin === new URL(devServerUrl).origin;
    } catch {
      return false;
    }
  }
  return targetUrl.startsWith('file://');
}

function handleDeepLink(rawUrl: string): void {
  const action = parseDeepLinkUrl(rawUrl);
  if (!action) return;

  if (action.type === 'auth_callback') {
    void handleAuthCallback(action.code).then(() => {
      mainWindow?.webContents.send('auth:changed', getAuthStatus());
    });
    return;
  }

  if (action.type === 'start_session') {
    mainWindow?.webContents.send('deeplink:start', { sessionId: action.sessionId });
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 960,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Security hardening: deny new windows & block navigation to non-app origins
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedAppOrigin(targetUrl)) {
      event.preventDefault();
    }
  });

  const devServerUrl = process.env['VITE_DEV_SERVER_URL'];
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }
}

function createRecorderWindow(): void {
  recorderWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  recorderWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  recorderWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedAppOrigin(targetUrl)) {
      event.preventDefault();
    }
  });

  const devServerUrl = process.env['VITE_DEV_SERVER_URL'];
  if (devServerUrl) {
    const base = devServerUrl.replace(/\/+$/, '');
    void recorderWindow.loadURL(`${base}/recorder.html`);
  } else {
    void recorderWindow.loadFile(path.join(__dirname, '../../dist/recorder.html'));
  }
}

function configureDisplayMediaHandler(): void {
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
    const chosen = sources.find((s) => s.id === pickedSourceId) ?? sources[0];
    if (!chosen) {
      callback({});
      return;
    }

    if (supportsSystemAudioLoopback()) {
      callback({ video: chosen, audio: 'loopback' });
    } else {
      callback({ video: chosen });
    }
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('auth:getState', () => getAuthStatus());
  ipcMain.handle('auth:signIn', async () => {
    await startDesktopSignIn();
    return { started: true };
  });
  ipcMain.handle('auth:signOut', async () => {
    await signOutDesktop();
    return { signedOut: true };
  });

  ipcMain.handle('projects:list', async () => {
    return fetchProjects();
  });

  ipcMain.handle('session:get', async (_event, sessionId: unknown) => {
    if (typeof sessionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
      throw new Error('Invalid session id');
    }
    return fetchRemoteSession(sessionId);
  });

  ipcMain.handle('sources:list', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
    });
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      thumbnailDataUrl: s.thumbnail.toDataURL(),
    }));
  });

  ipcMain.handle('session:start', async (_event, rawPayload: unknown) => {
    const payload = validateIpcPayload(desktopStartRequestSchema, rawPayload);

    let sessionId: string;
    if ('sessionId' in payload) {
      sessionId = payload.sessionId;
    } else {
      const created = await createRemoteSession({
        title: payload.title,
        meetingUrl: payload.meetingUrl,
        projectId: payload.projectId,
        consentConfirmed: payload.consentConfirmed,
      });
      sessionId = created.id;
    }

    pickedSourceId = payload.sourceId;
    await initSessionManifest(app.getPath('userData'), {
      sessionId,
      meetingUrl: payload.meetingUrl,
      sourceId: payload.sourceId,
    });

    if (desktopStore.canTransition('ready')) {
      desktopStore.transition('ready', {
        sessionId,
        meetingUrl: payload.meetingUrl,
        sourceId: payload.sourceId,
      });
    }

    await openSafeExternalUrl(payload.meetingUrl);
    recorderWindow?.webContents.send('recorder:control', { action: 'start', sessionId });
    return desktopStore.getState();
  });

  ipcMain.handle('system:capabilities', () => ({
    supportsSystemAudio: supportsSystemAudioLoopback(),
  }));

  ipcMain.handle('recorder:unfinished', async () => {
    const list = await findUnfinishedSessions(app.getPath('userData'));
    return list.map((m) => ({
      sessionId: m.sessionId,
      meetingUrl: m.meetingUrl,
      startedAt: m.startedAt,
      chunksCount: m.chunks.length,
    }));
  });

  ipcMain.handle('recorder:discard', async (_event, sessionId: unknown) => {
    if (typeof sessionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
      throw new Error('Invalid session id');
    }
    await discardSessionDir(app.getPath('userData'), sessionId);
  });

  ipcMain.handle('recorder:resumeUpload', async (_event, sessionId: unknown) => {
    if (typeof sessionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
      throw new Error('Invalid session id');
    }
    await updateManifestStatus(app.getPath('userData'), sessionId, 'uploading');
    if (desktopStore.canTransition('ready')) {
      desktopStore.transition('ready', { sessionId });
    }
  });

  ipcMain.handle('recorder:appendChunk', async (_event, raw: unknown) => {
    const data = raw as {
      sessionId: string;
      index: number;
      offsetMs: number;
      bytes: Uint8Array;
    };
    if (!data || typeof data.sessionId !== 'string' || !(data.bytes instanceof Uint8Array)) {
      throw new Error('Invalid chunk payload');
    }
    await appendSessionChunk(app.getPath('userData'), data);
  });

  ipcMain.handle('recorder:started', () => {
    if (desktopStore.canTransition('recording')) {
      desktopStore.transition('recording');
    }
  });

  ipcMain.handle('recorder:ended', async (_event, sessionId: unknown) => {
    const choice = await dialog.showMessageBox({
      type: 'question',
      buttons: ['Stop & Upload', 'Keep Session Open'],
      defaultId: 0,
      message: 'Screen sharing ended. Stop and upload this QA session?',
    });
    if (choice.response === 0 && typeof sessionId === 'string') {
      recorderWindow?.webContents.send('recorder:control', { action: 'stop', sessionId });
      await updateManifestStatus(app.getPath('userData'), sessionId, 'uploading');
      if (desktopStore.canTransition('stopping')) {
        desktopStore.transition('stopping');
      }
    }
  });

  ipcMain.handle('recorder:error', (_event, raw: unknown) => {
    const msg =
      raw && typeof raw === 'object' && 'message' in raw
        ? String((raw as { message: unknown }).message)
        : 'Recorder error';
    if (desktopStore.canTransition('error')) {
      desktopStore.transition('error', { errorMessage: msg });
    }
  });

  ipcMain.handle('session:command', (_event, rawPayload: unknown) => {
    const payload = validateIpcPayload(ipcCommandSchema, rawPayload);
    if (payload.command === 'pause' && desktopStore.canTransition('paused')) {
      recorderWindow?.webContents.send('recorder:control', {
        action: 'pause',
        sessionId: payload.sessionId,
      });
      return desktopStore.transition('paused');
    }
    if (payload.command === 'resume' && desktopStore.canTransition('recording')) {
      recorderWindow?.webContents.send('recorder:control', {
        action: 'resume',
        sessionId: payload.sessionId,
      });
      return desktopStore.transition('recording');
    }
    if (payload.command === 'mute' || payload.command === 'unmute') {
      recorderWindow?.webContents.send('recorder:control', {
        action: payload.command,
        sessionId: payload.sessionId,
      });
      return desktopStore.getState();
    }
    if (payload.command === 'stop' && desktopStore.canTransition('stopping')) {
      recorderWindow?.webContents.send('recorder:control', {
        action: 'stop',
        sessionId: payload.sessionId,
      });
      const next = desktopStore.transition('stopping');
      void runStopAndUploadFlow(payload.sessionId, 'default').catch((err: unknown) => {
        if (desktopStore.canTransition('error')) {
          desktopStore.transition('error', {
            errorMessage: err instanceof Error ? err.message : 'Upload failed',
          });
        }
      });
      return next;
    }
    return desktopStore.getState();
  });

  ipcMain.handle('store:getState', () => desktopStore.getState());

  ipcMain.handle('floating:setExpanded', (_event, expanded: unknown) => {
    setFloatingExpanded(expanded === true);
  });

  ipcMain.handle('floating:action', (_event, action: unknown) => {
    const state = desktopStore.getState();
    const sessionId = state.sessionId ?? '';
    if (!sessionId) return;

    if (action === 'screenshot') {
      void captureFullScreenshot(sessionId, 0);
    } else if (action === 'areaCapture') {
      openCaptureOverlay('region', sessionId, 0);
    }
  });

  ipcMain.handle('overlay:cancel', () => {
    closeCaptureOverlay();
  });

  ipcMain.handle('overlay:complete', async (_event, raw: unknown) => {
    closeCaptureOverlay();
    const payload = raw as {
      mode: 'region' | 'focus';
      sessionId: string;
      offsetMs: number;
      region?: { x: number; y: number; width: number; height: number };
      blurRegions?: Array<{ x: number; y: number; width: number; height: number }>;
      label?: string;
    };
    if (!payload?.sessionId) return;

    if (payload.mode === 'focus') {
      await captureFocusScreenshot(payload.sessionId, payload.offsetMs, payload.label);
    } else if (payload.region) {
      await captureRegionScreenshot(
        payload.sessionId,
        payload.offsetMs,
        payload.region,
        payload.blurRegions ?? [],
        payload.label,
      );
    }
  });

  ipcMain.handle('voice:getSettings', () => ({
    enabled: voiceState.enabled,
    deviceId: voiceState.deviceId,
    recentPhrases: voiceState.recentPhrases,
    fallbackActive: voiceState.fallbackActive,
  }));

  ipcMain.handle('voice:setSettings', (_event, raw: unknown) => {
    const patch = raw as { enabled?: boolean; deviceId?: string };
    if (typeof patch?.enabled === 'boolean') voiceState.enabled = patch.enabled;
    if (typeof patch?.deviceId === 'string') voiceState.deviceId = patch.deviceId;
    return {
      enabled: voiceState.enabled,
      deviceId: voiceState.deviceId,
      recentPhrases: voiceState.recentPhrases,
      fallbackActive: voiceState.fallbackActive,
    };
  });

  ipcMain.handle('voice:phrase', async (_event, raw: unknown) => {
    const data = raw as { sessionId: string; phrase: string; offsetMs: number };
    if (data?.sessionId && typeof data.phrase === 'string') {
      await processRecognizedPhrase(data.sessionId, data.phrase, data.offsetMs ?? 0);
    }
  });

  ipcMain.handle('voice:activity', (_event, active: unknown) => {
    getFloatingWindow()?.webContents.send('voice:activity', active === true);
  });

  ipcMain.handle('voice:fallback', () => {
    voiceState.fallbackActive = true;
    globalShortcut.register('CommandOrControl+Shift+V', () => {
      const sessionId = desktopStore.getState().sessionId;
      if (sessionId) {
        recorderWindow?.webContents.send('recorder:control', { action: 'ptt', sessionId });
      }
    });
  });

  ipcMain.handle('telemetry:getEnabled', () => isTelemetryEnabled());
  ipcMain.handle('telemetry:setEnabled', (_event, enabled: unknown) => {
    setTelemetryEnabled(enabled === true);
    return isTelemetryEnabled();
  });
  ipcMain.handle('telemetry:reportError', async (_event, raw: unknown) => {
    const data = raw as { message?: string; stack?: string };
    await reportDesktopError({
      message: typeof data?.message === 'string' ? data.message : 'Renderer error',
      stack: typeof data?.stack === 'string' ? data.stack : undefined,
      sessionId: desktopStore.getState().sessionId,
    });
  });

  ipcMain.handle('voice:pttTranscribe', async (_event, raw: unknown) => {
    const data = raw as { sessionId: string; bytes: Uint8Array; offsetMs: number };
    if (!data?.sessionId || !(data.bytes instanceof Uint8Array)) return;
    const token = getAccessToken();
    const form = new FormData();
    const copy = new Uint8Array(data.bytes.byteLength);
    copy.set(data.bytes);
    form.append('audio', new Blob([copy], { type: 'audio/webm' }), 'ptt.webm');
    const res = await fetch(`${getWebUrl()}/api/voice/transcribe`, {
      method: 'POST',
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    if (res.ok) {
      const json = (await res.json()) as { ok: boolean; data?: { text?: string } };
      if (json.ok && json.data?.text) {
        await processRecognizedPhrase(data.sessionId, json.data.text, data.offsetMs ?? 0);
      }
    }
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.setAsDefaultProtocolClient('testlens');

  app.on('second-instance', (_event, argv) => {
    const deepLinkArg = argv.find((arg) => arg.startsWith('testlens://'));
    if (deepLinkArg) {
      handleDeepLink(deepLinkArg);
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    handleDeepLink(url);
  });

  app.whenReady().then(() => {
    process.on('uncaughtException', (err) => {
      void reportDesktopError({
        message: err.message,
        stack: err.stack,
        sessionId: desktopStore.getState().sessionId,
      });
    });
    process.on('unhandledRejection', (reason) => {
      void reportDesktopError({
        message: reason instanceof Error ? reason.message : String(reason),
        stack: reason instanceof Error ? reason.stack : undefined,
        sessionId: desktopStore.getState().sessionId,
      });
    });
    void flushTelemetryQueue();

    configureDisplayMediaHandler();
    registerIpcHandlers();
    createWindow();
    createRecorderWindow();
    void createFloatingWindow();

    desktopStore.subscribe((state) => {
      mainWindow?.webContents.send('store:changed', state);
      getFloatingWindow()?.webContents.send('store:changed', state);
    });

    registerFloatingHotkeys((action) => {
      mainWindow?.webContents.send('hotkey:action', action);
      getFloatingWindow()?.webContents.send('hotkey:action', action);
    });

    const initialDeepLink = process.argv.find((arg) => arg.startsWith('testlens://'));
    if (initialDeepLink) {
      handleDeepLink(initialDeepLink);
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('will-quit', () => {
    unregisterFloatingHotkeys();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

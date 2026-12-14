import { contextBridge, ipcRenderer } from 'electron';
import type {
  CreateSessionInput,
  IpcCommandPayload,
  IpcStartSessionPayload,
  ProjectRow,
  SessionRow,
} from '@testlens/shared';

export interface DesktopAuthStatus {
  signedIn: boolean;
  email: string | null;
}

export interface DesktopCaptureSource {
  id: string;
  name: string;
  thumbnailDataUrl: string;
}

export interface DesktopStoreStateSnapshot {
  phase: string;
  sessionId: string | null;
  uploadProgressPct: number;
}

export interface RecorderControlMessage {
  action: 'start' | 'pause' | 'resume' | 'mute' | 'unmute' | 'stop' | 'ptt';
  sessionId: string;
}

export interface VoiceSettingsState {
  enabled: boolean;
  deviceId: string;
  recentPhrases: string[];
  fallbackActive: boolean;
}

export interface UnfinishedSessionSummary {
  sessionId: string;
  meetingUrl: string;
  startedAt: string;
  chunksCount: number;
}

export interface OverlayCapturePayload {
  mode: 'region' | 'focus';
  sessionId: string;
  offsetMs: number;
  region?: { x: number; y: number; width: number; height: number };
  blurRegions?: Array<{ x: number; y: number; width: number; height: number }>;
  label?: string;
}

export interface DesktopApi {
  getAuthState: () => Promise<DesktopAuthStatus>;
  signIn: () => Promise<{ started: boolean }>;
  signOut: () => Promise<{ signedOut: boolean }>;
  listProjects: () => Promise<ProjectRow[]>;
  getSession: (sessionId: string) => Promise<SessionRow>;
  listSources: () => Promise<DesktopCaptureSource[]>;
  getSystemCapabilities: () => Promise<{ supportsSystemAudio: boolean }>;
  getUnfinishedSessions: () => Promise<UnfinishedSessionSummary[]>;
  discardUnfinishedSession: (sessionId: string) => Promise<void>;
  resumeUnfinishedSession: (sessionId: string) => Promise<void>;
  startSession: (
    payload: IpcStartSessionPayload | (CreateSessionInput & { sourceId: string }),
  ) => Promise<unknown>;
  sendCommand: (payload: IpcCommandPayload) => Promise<unknown>;
  setFloatingExpanded: (expanded: boolean) => Promise<void>;
  triggerAction: (action: 'screenshot' | 'areaCapture') => Promise<void>;
  appendRecorderChunk: (payload: {
    sessionId: string;
    index: number;
    offsetMs: number;
    bytes: Uint8Array;
  }) => Promise<void>;
  notifyRecorderStarted: (sessionId: string) => Promise<void>;
  notifyRecorderEnded: (sessionId: string) => Promise<void>;
  notifyRecorderError: (sessionId: string, message: string) => Promise<void>;
  completeOverlayCapture: (payload: OverlayCapturePayload) => Promise<void>;
  cancelOverlayCapture: () => Promise<void>;
  getVoiceSettings: () => Promise<VoiceSettingsState>;
  setVoiceSettings: (patch: {
    enabled?: boolean;
    deviceId?: string;
  }) => Promise<VoiceSettingsState>;
  reportVoicePhrase: (sessionId: string, phrase: string, offsetMs: number) => Promise<void>;
  reportVoiceActivity: (active: boolean) => Promise<void>;
  reportVoiceFallback: (reason: string) => Promise<void>;
  transcribePushToTalk: (sessionId: string, bytes: Uint8Array, offsetMs: number) => Promise<void>;
  getTelemetryEnabled: () => Promise<boolean>;
  setTelemetryEnabled: (enabled: boolean) => Promise<boolean>;
  reportTelemetryError: (input: { message: string; stack?: string }) => Promise<void>;
  onAuthChanged: (cb: (status: DesktopAuthStatus) => void) => () => void;
  onDeepLinkStart: (cb: (payload: { sessionId: string }) => void) => () => void;
  onStoreState: (cb: (state: DesktopStoreStateSnapshot) => void) => () => void;
  onRecorderControl: (cb: (msg: RecorderControlMessage) => void) => () => void;
  onFloatingFlash: (cb: () => void) => () => void;
  onVoiceActivity: (cb: (active: boolean) => void) => () => void;
  onVoicePhrasesUpdated: (cb: (phrases: string[]) => void) => () => void;
}

const api: DesktopApi = {
  getAuthState: () => ipcRenderer.invoke('auth:getState'),
  signIn: () => ipcRenderer.invoke('auth:signIn'),
  signOut: () => ipcRenderer.invoke('auth:signOut'),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  getSession: (sessionId) => ipcRenderer.invoke('session:get', sessionId),
  listSources: () => ipcRenderer.invoke('sources:list'),
  getSystemCapabilities: () => ipcRenderer.invoke('system:capabilities'),
  getUnfinishedSessions: () => ipcRenderer.invoke('recorder:unfinished'),
  discardUnfinishedSession: (sessionId) => ipcRenderer.invoke('recorder:discard', sessionId),
  resumeUnfinishedSession: (sessionId) => ipcRenderer.invoke('recorder:resumeUpload', sessionId),
  startSession: (payload) => ipcRenderer.invoke('session:start', payload),
  sendCommand: (payload) => ipcRenderer.invoke('session:command', payload),
  setFloatingExpanded: (expanded) => ipcRenderer.invoke('floating:setExpanded', expanded),
  triggerAction: (action) => ipcRenderer.invoke('floating:action', action),
  appendRecorderChunk: (payload) => ipcRenderer.invoke('recorder:appendChunk', payload),
  notifyRecorderStarted: (sessionId) => ipcRenderer.invoke('recorder:started', sessionId),
  notifyRecorderEnded: (sessionId) => ipcRenderer.invoke('recorder:ended', sessionId),
  notifyRecorderError: (sessionId, message) =>
    ipcRenderer.invoke('recorder:error', { sessionId, message }),
  completeOverlayCapture: (payload) => ipcRenderer.invoke('overlay:complete', payload),
  cancelOverlayCapture: () => ipcRenderer.invoke('overlay:cancel'),
  getVoiceSettings: () => ipcRenderer.invoke('voice:getSettings'),
  setVoiceSettings: (patch) => ipcRenderer.invoke('voice:setSettings', patch),
  reportVoicePhrase: (sessionId, phrase, offsetMs) =>
    ipcRenderer.invoke('voice:phrase', { sessionId, phrase, offsetMs }),
  reportVoiceActivity: (active) => ipcRenderer.invoke('voice:activity', active),
  reportVoiceFallback: (reason) => ipcRenderer.invoke('voice:fallback', reason),
  transcribePushToTalk: (sessionId, bytes, offsetMs) =>
    ipcRenderer.invoke('voice:pttTranscribe', { sessionId, bytes, offsetMs }),
  getTelemetryEnabled: () => ipcRenderer.invoke('telemetry:getEnabled'),
  setTelemetryEnabled: (enabled) => ipcRenderer.invoke('telemetry:setEnabled', enabled),
  reportTelemetryError: (input) => ipcRenderer.invoke('telemetry:reportError', input),
  onAuthChanged: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, status: DesktopAuthStatus) => cb(status);
    ipcRenderer.on('auth:changed', listener);
    return () => ipcRenderer.removeListener('auth:changed', listener);
  },
  onDeepLinkStart: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, data: { sessionId: string }) => cb(data);
    ipcRenderer.on('deeplink:start', listener);
    return () => ipcRenderer.removeListener('deeplink:start', listener);
  },
  onStoreState: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, state: DesktopStoreStateSnapshot) =>
      cb(state);
    ipcRenderer.on('store:changed', listener);
    return () => ipcRenderer.removeListener('store:changed', listener);
  },
  onRecorderControl: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, msg: RecorderControlMessage) => cb(msg);
    ipcRenderer.on('recorder:control', listener);
    return () => ipcRenderer.removeListener('recorder:control', listener);
  },
  onFloatingFlash: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('floating:flash', listener);
    return () => ipcRenderer.removeListener('floating:flash', listener);
  },
  onVoiceActivity: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, active: boolean) => cb(active);
    ipcRenderer.on('voice:activity', listener);
    return () => ipcRenderer.removeListener('voice:activity', listener);
  },
  onVoicePhrasesUpdated: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, phrases: string[]) => cb(phrases);
    ipcRenderer.on('voice:phrases', listener);
    return () => ipcRenderer.removeListener('voice:phrases', listener);
  },
};

contextBridge.exposeInMainWorld('api', api);

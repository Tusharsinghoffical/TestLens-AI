export const APP_NAME = 'TestLens AI';

export const UPLOAD_LIMITS = {
  RECORDING_MAX_BYTES: 50 * 1024 * 1024, // 50 MB
  SCREENSHOT_MAX_BYTES: 10 * 1024 * 1024, // 10 MB
  REPORT_MAX_BYTES: 20 * 1024 * 1024, // 20 MB
  AUDIO_CHUNK_MAX_BYTES: 25 * 1024 * 1024, // 25 MB
  TUS_CHUNK_SIZE_BYTES: 6 * 1024 * 1024, // 6 MB
} as const;

export const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low', 'info'] as const;

export const KEYBOARD_SHORTCUTS = {
  screenshot: 'CommandOrControl+Shift+S',
  areaCapture: 'CommandOrControl+Shift+A',
  pauseResume: 'CommandOrControl+Shift+P',
  mute: 'CommandOrControl+Shift+M',
} as const;

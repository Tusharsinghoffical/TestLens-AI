import type { DesktopApi } from '../../preload/index';

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

declare global {
  interface Window {
    api: DesktopApi;
  }
}

const widgetEl = document.getElementById('widget')!;
const recDotEl = document.getElementById('rec-dot')!;
const micDotEl = document.getElementById('mic-dot')!;
const timerEl = document.getElementById('timer')!;
const statusEl = document.getElementById('status-text')!;
const controlsEl = document.getElementById('controls')!;
const undoToastEl = document.getElementById('undo-toast')!;

let expanded = true;
let paused = false;
let muted = false;
let currentSessionId = '';
let currentPhase = 'idle';
let startedAtMs: number | null = null;
let stopTimer: ReturnType<typeof setTimeout> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

function resetIdleTimer(): void {
  widgetEl.classList.remove('idle');
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!stopTimer) {
      widgetEl.classList.add('idle');
    }
  }, 3000);
}

function updateStatusText(phase: string, uploadProgressPct: number): void {
  currentPhase = phase;
  const isRecording = phase === 'recording';
  recDotEl.classList.toggle('recording', isRecording);

  if (isRecording && startedAtMs === null) {
    startedAtMs = Date.now();
  } else if (phase === 'idle' || phase === 'done') {
    startedAtMs = null;
  }

  switch (phase) {
    case 'recording':
      statusEl.textContent = 'Recording';
      break;
    case 'paused':
      statusEl.textContent = 'Paused';
      break;
    case 'uploading':
      statusEl.textContent = `Uploading ${Math.round(uploadProgressPct)}%`;
      break;
    case 'analysing':
      statusEl.textContent = 'Analysing';
      break;
    default:
      statusEl.textContent = 'Not capturing';
  }
}

setInterval(() => {
  if (currentPhase === 'recording' && startedAtMs !== null) {
    timerEl.textContent = formatMs(Date.now() - startedAtMs);
  }
}, 500);

document.getElementById('btn-toggle')?.addEventListener('click', () => {
  expanded = !expanded;
  controlsEl.classList.toggle('hidden', !expanded);
  statusEl.classList.toggle('hidden', !expanded);
  timerEl.classList.toggle('hidden', !expanded);
  void window.api.setFloatingExpanded(expanded);
  window.addEventListener('error', (event) => {
    void window.api.reportTelemetryError({
      message: event.message || 'Floating widget error',
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  resetIdleTimer();
});

document.getElementById('btn-shot')?.addEventListener('click', () => {
  void window.api.triggerAction('screenshot');
  window.addEventListener('error', (event) => {
    void window.api.reportTelemetryError({
      message: event.message || 'Floating widget error',
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  resetIdleTimer();
});

document.getElementById('btn-area')?.addEventListener('click', () => {
  void window.api.triggerAction('areaCapture');
  window.addEventListener('error', (event) => {
    void window.api.reportTelemetryError({
      message: event.message || 'Floating widget error',
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  resetIdleTimer();
});

document.getElementById('btn-pause')?.addEventListener('click', () => {
  paused = !paused;
  if (currentSessionId) {
    void window.api.sendCommand({
      sessionId: currentSessionId,
      command: paused ? 'pause' : 'resume',
    });
  }
  window.addEventListener('error', (event) => {
    void window.api.reportTelemetryError({
      message: event.message || 'Floating widget error',
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  resetIdleTimer();
});

document.getElementById('btn-mute')?.addEventListener('click', () => {
  muted = !muted;
  if (currentSessionId) {
    void window.api.sendCommand({
      sessionId: currentSessionId,
      command: muted ? 'mute' : 'unmute',
    });
  }
  window.addEventListener('error', (event) => {
    void window.api.reportTelemetryError({
      message: event.message || 'Floating widget error',
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  resetIdleTimer();
});

document.getElementById('btn-bug')?.addEventListener('click', () => {
  if (currentSessionId) {
    void window.api.sendCommand({ sessionId: currentSessionId, command: 'mark_bug' });
  }
  window.addEventListener('error', (event) => {
    void window.api.reportTelemetryError({
      message: event.message || 'Floating widget error',
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  resetIdleTimer();
});

document.getElementById('btn-stop')?.addEventListener('click', () => {
  if (stopTimer) return;
  undoToastEl.classList.remove('hidden');
  widgetEl.classList.remove('idle');

  stopTimer = setTimeout(() => {
    stopTimer = null;
    undoToastEl.classList.add('hidden');
    if (currentSessionId) {
      void window.api.sendCommand({ sessionId: currentSessionId, command: 'stop' });
    }
  }, 3000);
});

document.getElementById('btn-undo')?.addEventListener('click', () => {
  if (stopTimer) {
    clearTimeout(stopTimer);
    stopTimer = null;
  }
  undoToastEl.classList.add('hidden');
  window.addEventListener('error', (event) => {
    void window.api.reportTelemetryError({
      message: event.message || 'Floating widget error',
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  resetIdleTimer();
});

widgetEl.addEventListener('mousemove', resetIdleTimer);
widgetEl.addEventListener('keydown', resetIdleTimer);

window.api.onStoreState((state) => {
  currentSessionId = state.sessionId ?? '';
  updateStatusText(state.phase, state.uploadProgressPct);
});

window.api.onFloatingFlash(() => {
  widgetEl.style.boxShadow = '0 0 0 2px #38bdf8';
  setTimeout(() => {
    widgetEl.style.boxShadow = '';
  }, 250);
});

window.api.onVoiceActivity((active) => {
  micDotEl.style.background = active ? '#22c55e' : '#64748b';
});

window.addEventListener('error', (event) => {
  void window.api.reportTelemetryError({
    message: event.message || 'Floating widget error',
    stack: event.error instanceof Error ? event.error.stack : undefined,
  });
});

resetIdleTimer();

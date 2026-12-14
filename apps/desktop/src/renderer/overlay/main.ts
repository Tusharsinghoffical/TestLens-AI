import type { DesktopApi } from '../../preload/index';

declare global {
  interface Window {
    api: DesktopApi;
  }
}

const params = new URLSearchParams(window.location.search);
const mode = params.get('mode') === 'focus' ? 'focus' : 'region';
const sessionId = params.get('sessionId') ?? '';
const offsetMs = Number(params.get('offsetMs') ?? '0');

const selectionEl = document.getElementById('selection')!;
const readoutEl = document.getElementById('size-readout')!;
const noteInput = document.getElementById('note-input') as HTMLInputElement;
const blurBtn = document.getElementById('btn-blur')!;
const hintEl = document.getElementById('hint')!;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

let dragging = false;
let startX = 0;
let startY = 0;
let currentRect: Rect | null = null;
let blurMode = false;
const blurRegions: Rect[] = [];

if (mode === 'focus') {
  hintEl.textContent = 'Click anywhere to capture 400x300 around cursor • Esc to cancel';
  selectionEl.style.display = 'block';
  selectionEl.style.width = '400px';
  selectionEl.style.height = '300px';
}

function updateSelectionBox(rect: Rect): void {
  selectionEl.style.display = 'block';
  selectionEl.style.left = `${rect.x}px`;
  selectionEl.style.top = `${rect.y}px`;
  selectionEl.style.width = `${rect.width}px`;
  selectionEl.style.height = `${rect.height}px`;

  readoutEl.style.display = 'block';
  readoutEl.style.left = `${rect.x}px`;
  readoutEl.style.top = `${Math.max(4, rect.y - 24)}px`;
  readoutEl.textContent = `${rect.width} x ${rect.height}`;
}

function submitCapture(): void {
  const label = noteInput.value.trim() || undefined;
  if (mode === 'focus') {
    void window.api.completeOverlayCapture({
      mode: 'focus',
      sessionId,
      offsetMs,
      label,
    });
    return;
  }

  if (!currentRect || currentRect.width < 2 || currentRect.height < 2) {
    return;
  }

  void window.api.completeOverlayCapture({
    mode: 'region',
    sessionId,
    offsetMs,
    region: currentRect,
    blurRegions,
    label,
  });
}

blurBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  blurMode = !blurMode;
  blurBtn.textContent = blurMode ? 'Blur Mode: On' : 'Blur Mode: Off';
});

document.getElementById('btn-confirm')?.addEventListener('click', (e) => {
  e.stopPropagation();
  submitCapture();
});

window.addEventListener('mousedown', (e) => {
  if ((e.target as HTMLElement)?.closest('#toolbar')) return;

  if (mode === 'focus') {
    submitCapture();
    return;
  }

  dragging = true;
  startX = e.clientX;
  startY = e.clientY;
});

window.addEventListener('mousemove', (e) => {
  if (mode === 'focus') {
    const x = Math.max(0, Math.min(window.innerWidth - 400, e.clientX - 200));
    const y = Math.max(0, Math.min(window.innerHeight - 300, e.clientY - 150));
    updateSelectionBox({ x, y, width: 400, height: 300 });
    return;
  }

  if (!dragging) return;
  const x = Math.min(startX, e.clientX);
  const y = Math.min(startY, e.clientY);
  const width = Math.max(1, Math.abs(e.clientX - startX));
  const height = Math.max(1, Math.abs(e.clientY - startY));
  if (!blurMode) {
    currentRect = { x, y, width, height };
    updateSelectionBox(currentRect);
  }
});

window.addEventListener('mouseup', (e) => {
  if (!dragging) return;
  dragging = false;
  if (blurMode && currentRect) {
    const x = Math.min(startX, e.clientX) - currentRect.x;
    const y = Math.min(startY, e.clientY) - currentRect.y;
    const width = Math.max(1, Math.abs(e.clientX - startX));
    const height = Math.max(1, Math.abs(e.clientY - startY));
    blurRegions.push({ x, y, width, height });
    blurMode = false;
    blurBtn.textContent = 'Blur Mode: Off';
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    void window.api.cancelOverlayCapture();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    submitCapture();
  }
});

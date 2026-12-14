const ROOT_ID = 'testlens-ext-root';

interface WidgetPosition {
  x: number;
  y: number;
}

function injectPageHook(): void {
  if (document.getElementById('testlens-page-hook-script')) return;
  const script = document.createElement('script');
  script.id = 'testlens-page-hook-script';
  script.src = chrome.runtime.getURL('page-hook.js');
  (document.head || document.documentElement).appendChild(script);
}

async function cropDataUrl(
  dataUrl: string,
  rect: { x: number; y: number; width: number; height: number },
): Promise<string> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load screenshot'));
    img.src = dataUrl;
  });
  const dpr = window.devicePixelRatio || 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(
    img,
    Math.round(rect.x * dpr),
    Math.round(rect.y * dpr),
    canvas.width,
    canvas.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return canvas.toDataURL('image/png');
}

async function mountWidget(): Promise<void> {
  if (document.getElementById(ROOT_ID)) return;

  injectPageHook();

  const host = document.createElement('div');
  host.id = ROOT_ID;
  host.style.position = 'fixed';
  host.style.zIndex = '2147483647';
  host.style.bottom = '20px';
  host.style.right = '20px';

  const saved = await chrome.storage.local.get(['widgetPos', 'devMode']);
  const pos = saved['widgetPos'] as WidgetPosition | undefined;
  if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
    host.style.bottom = 'auto';
    host.style.right = 'auto';
    host.style.left = `${pos.x}px`;
    host.style.top = `${pos.y}px`;
  }

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      .pill {
        display: flex;
        align-items: center;
        gap: 6px;
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 9999px;
        padding: 6px 10px;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 12px;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
        user-select: none;
        cursor: grab;
      }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: #94a3b8;
        flex-shrink: 0;
      }
      .dot.connected { background: #22c55e; }
      .badge {
        display: none;
        background: #0284c7;
        color: #fff;
        border-radius: 9999px;
        padding: 2px 6px;
        font-size: 11px;
        font-weight: 600;
      }
      .badge.active { display: inline-block; }
      button {
        background: #1e293b;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 6px;
        padding: 4px 7px;
        font-size: 11px;
        cursor: pointer;
      }
      button:hover { background: #334155; }
    </style>
    <div class="pill" id="pill" role="region" aria-label="TestLens AI Controls">
      <span class="dot" id="status-dot" title="Desktop status"></span>
      <span class="badge" id="sharing-badge">Sharing detected</span>
      <button type="button" id="btn-shot" title="Capture tab screenshot">Shot</button>
      <button type="button" id="btn-region" title="Capture region">Region</button>
      <button type="button" id="btn-pause" title="Pause or resume desktop recording">Pause</button>
      <button type="button" id="btn-mute" title="Mute or unmute microphone">Mute</button>
    </div>
  `;

  document.documentElement.appendChild(host);

  const pill = shadow.getElementById('pill') as HTMLDivElement;
  const dot = shadow.getElementById('status-dot') as HTMLSpanElement;
  const sharingBadge = shadow.getElementById('sharing-badge') as HTMLSpanElement;
  const btnShot = shadow.getElementById('btn-shot') as HTMLButtonElement;
  const btnRegion = shadow.getElementById('btn-region') as HTMLButtonElement;
  const btnPause = shadow.getElementById('btn-pause') as HTMLButtonElement;
  const btnMute = shadow.getElementById('btn-mute') as HTMLButtonElement;

  let paused = false;
  let muted = false;

  // Sync dev mode to page-hook
  window.postMessage(
    { source: 'testlens-content', type: 'SET_DEV_MODE', enabled: Boolean(saved['devMode']) },
    '*',
  );

  const refreshStatus = async () => {
    try {
      const res = (await chrome.runtime.sendMessage({ type: 'GET_STATUS' })) as
        { connected?: boolean } | undefined;
      dot.classList.toggle('connected', Boolean(res?.connected));
      dot.title = res?.connected ? 'Desktop app connected' : 'Desktop app disconnected';
    } catch {
      dot.classList.remove('connected');
    }
  };
  void refreshStatus();

  // Dragging
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;

  pill.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).tagName === 'BUTTON') return;
    dragging = true;
    const rect = host.getBoundingClientRect();
    startX = e.clientX;
    startY = e.clientY;
    origLeft = rect.left;
    origTop = rect.top;
    pill.setPointerCapture(e.pointerId);
  });

  pill.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const nextX = Math.max(8, Math.min(window.innerWidth - 100, origLeft + (e.clientX - startX)));
    const nextY = Math.max(8, Math.min(window.innerHeight - 50, origTop + (e.clientY - startY)));
    host.style.bottom = 'auto';
    host.style.right = 'auto';
    host.style.left = `${nextX}px`;
    host.style.top = `${nextY}px`;
  });

  pill.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    const rect = host.getBoundingClientRect();
    void chrome.storage.local.set({ widgetPos: { x: rect.left, y: rect.top } });
  });

  btnShot.addEventListener('click', () => {
    void chrome.runtime.sendMessage({ type: 'CAPTURE_TAB_SCREENSHOT' });
  });

  btnRegion.addEventListener('click', () => {
    const overlay = document.createElement('div');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483646;cursor:crosshair;background:rgba(0,0,0,0.2);';
    const box = document.createElement('div');
    box.style.cssText =
      'position:fixed;border:2px solid #38bdf8;background:rgba(56,189,248,0.15);display:none;';
    overlay.appendChild(box);
    document.documentElement.appendChild(overlay);

    let sx = 0;
    let sy = 0;
    let active = false;

    overlay.addEventListener('mousedown', (ev) => {
      active = true;
      sx = ev.clientX;
      sy = ev.clientY;
      box.style.display = 'block';
    });
    overlay.addEventListener('mousemove', (ev) => {
      if (!active) return;
      box.style.left = `${Math.min(sx, ev.clientX)}px`;
      box.style.top = `${Math.min(sy, ev.clientY)}px`;
      box.style.width = `${Math.abs(ev.clientX - sx)}px`;
      box.style.height = `${Math.abs(ev.clientY - sy)}px`;
    });
    overlay.addEventListener('mouseup', async (ev) => {
      active = false;
      const rect = {
        x: Math.min(sx, ev.clientX),
        y: Math.min(sy, ev.clientY),
        width: Math.abs(ev.clientX - sx),
        height: Math.abs(ev.clientY - sy),
      };
      overlay.remove();
      if (rect.width < 4 || rect.height < 4) return;
      const capture = (await chrome.runtime.sendMessage({
        type: 'CAPTURE_TAB_SCREENSHOT',
      })) as { ok?: boolean; dataUrl?: string };
      if (capture?.dataUrl) {
        const cropped = await cropDataUrl(capture.dataUrl, rect);
        await chrome.runtime.sendMessage({ type: 'CAPTURE_TAB_SCREENSHOT', dataUrl: cropped });
      }
    });
  });

  btnPause.addEventListener('click', () => {
    paused = !paused;
    btnPause.textContent = paused ? 'Resume' : 'Pause';
    void chrome.runtime.sendMessage({
      type: 'DESKTOP_COMMAND',
      action: paused ? 'pause' : 'resume',
    });
  });

  btnMute.addEventListener('click', () => {
    muted = !muted;
    btnMute.textContent = muted ? 'Unmute' : 'Mute';
    void chrome.runtime.sendMessage({
      type: 'DESKTOP_COMMAND',
      action: muted ? 'mute' : 'unmute',
    });
  });

  // Listen to page-hook events (getDisplayMedia + dev mode console/network errors)
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') return;
    const data = event.data as { source?: string; type?: string; event?: unknown };
    if (data.source !== 'testlens-page-hook') return;

    if (data.type === 'DISPLAY_MEDIA_STARTED') {
      sharingBadge.classList.add('active');
      void chrome.runtime.sendMessage({ type: 'SHARING_STATE', sharing: true });
    } else if (data.type === 'DISPLAY_MEDIA_ENDED') {
      sharingBadge.classList.remove('active');
      void chrome.runtime.sendMessage({ type: 'SHARING_STATE', sharing: false });
    } else if (data.type === 'DEV_CONSOLE_EVENT' && data.event) {
      void chrome.runtime.sendMessage({ type: 'CONSOLE_EVENT', event: data.event });
    }
  });
}

void mountWidget();

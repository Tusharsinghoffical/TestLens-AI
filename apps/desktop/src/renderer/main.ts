import type { DesktopApi, DesktopCaptureSource } from '../preload/index';

declare global {
  interface Window {
    api: DesktopApi;
  }
}

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app mount point');
}

let prefilledSessionId: string | null = null;
let selectedSourceId = '';
let sources: DesktopCaptureSource[] = [];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function render(): Promise<void> {
  const [auth, capabilities, unfinished, voiceSettings, telemetryOn, devices] = await Promise.all([
    window.api.getAuthState(),
    window.api.getSystemCapabilities().catch(() => ({ supportsSystemAudio: true })),
    window.api.getUnfinishedSessions().catch(() => []),
    window.api
      .getVoiceSettings()
      .catch(() => ({ enabled: true, deviceId: '', recentPhrases: [], fallbackActive: false })),
    window.api.getTelemetryEnabled().catch(() => true),
    navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? Promise.resolve([]),
  ]);
  const mics = devices.filter((d) => d.kind === 'audioinput');
  sources = await window.api.listSources().catch(() => []);
  if (!selectedSourceId && sources[0]) {
    selectedSourceId = sources[0].id;
  }

  const osWarningHtml = !capabilities.supportsSystemAudio
    ? `<div role="status" style="margin-bottom:14px;padding:10px 12px;border-radius:8px;border:1px solid #f59e0b;background:#fef3c7;color:#92400e;font-size:12px;">
        System audio loopback is not supported on this OS; only microphone audio will be recorded.
       </div>`
    : '';

  const recoveryHtml =
    unfinished.length > 0
      ? `<div role="region" aria-label="Crash recovery" style="margin-bottom:14px;padding:12px;border-radius:8px;border:1px solid #38bdf8;background:#e0f2fe;color:#0c4a6e;font-size:12px;display:grid;gap:8px;">
          <strong>Unfinished recording found (${unfinished.length})</strong>
          ${unfinished
            .map(
              (u) => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span>Session ${escapeHtml(u.sessionId)} (${u.chunksCount} chunks)</span>
              <div style="display:flex;gap:6px;">
                <button type="button" data-resume-id="${escapeHtml(u.sessionId)}" style="padding:4px 8px;border-radius:4px;border:none;background:#0284c7;color:#fff;cursor:pointer;">Resume upload</button>
                <button type="button" data-discard-id="${escapeHtml(u.sessionId)}" style="padding:4px 8px;border-radius:4px;border:1px solid #94a3b8;background:#fff;cursor:pointer;">Discard</button>
              </div>
            </div>
          `,
            )
            .join('')}
        </div>`
      : '';

  let projectsHtml = '<option value="">No project</option>';
  if (auth.signedIn) {
    const projects = await window.api.listProjects().catch(() => []);
    projectsHtml += projects
      .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
      .join('');
  }

  const sourcesHtml = sources
    .map(
      (s) => `
      <button
        type="button"
        data-source-id="${escapeHtml(s.id)}"
        style="text-align:left;padding:8px;border-radius:8px;border:2px solid ${
          s.id === selectedSourceId ? '#2563eb' : '#cbd5e1'
        };background:#fff;cursor:pointer;"
      >
        <img src="${s.thumbnailDataUrl}" alt="${escapeHtml(s.name)}" style="width:100%;height:90px;object-fit:cover;border-radius:4px;" />
        <div style="margin-top:6px;font-size:12px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(s.name)}</div>
      </button>
    `,
    )
    .join('');

  root!.innerHTML = `
    ${osWarningHtml}
    ${recoveryHtml}
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
      <div>
        <h1 style="margin:0;font-size:20px;">TestLens AI Capture</h1>
        <p style="margin:4px 0 0;font-size:13px;color:#475569;">
          ${auth.signedIn ? `Signed in${auth.email ? ` as ${escapeHtml(auth.email)}` : ''}` : 'Not signed in'}
        </p>
      </div>
      <div>
        ${
          auth.signedIn
            ? '<button id="btn-signout" type="button" style="padding:8px 14px;border-radius:6px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;">Sign out</button>'
            : '<button id="btn-signin" type="button" style="padding:8px 14px;border-radius:6px;border:none;background:#2563eb;color:#fff;cursor:pointer;">Sign in with browser</button>'
        }
      </div>
    </div>

    <form id="start-form" style="display:grid;gap:14px;background:#fff;padding:20px;border-radius:12px;border:1px solid #e2e8f0;">
      <label style="display:grid;gap:4px;font-size:13px;font-weight:500;">
        Session Title
        <input id="input-title" required placeholder="Checkout regression test" style="padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;" />
      </label>

      <label style="display:grid;gap:4px;font-size:13px;font-weight:500;">
        Meeting URL (Google Meet, Zoom, or Teams)
        <input id="input-url" type="url" required placeholder="https://meet.google.com/abc-defg-hij" style="padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;" />
      </label>

      <label style="display:grid;gap:4px;font-size:13px;font-weight:500;">
        Project
        <select id="select-project" style="padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;">
          ${projectsHtml}
        </select>
      </label>

      <div>
        <div style="font-size:13px;font-weight:500;margin-bottom:8px;">Select Screen or Window</div>
        <div id="source-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;">
          ${sourcesHtml || '<p style="font-size:12px;color:#64748b;">No capture sources available.</p>'}
        </div>
      </div>

      <label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;">
        <input id="input-consent" type="checkbox" required style="margin-top:3px;" />
        <span>I confirm all meeting participants have consented to screen and audio recording.</span>
      </label>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <button id="btn-copy-notice" type="button" style="padding:6px 10px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;font-size:12px;cursor:pointer;">
          Copy notice to paste in meeting chat
        </button>
        <span id="copy-status" style="font-size:12px;color:#059669;"></span>
      </div>

      <p id="form-error" role="alert" style="margin:0;font-size:12px;color:#dc2626;display:none;"></p>

      <button type="submit" style="padding:10px 16px;border-radius:8px;border:none;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;">
        Start Session &amp; Open Meeting
      </button>
    </form>

    <section aria-label="Voice control settings" style="margin-top:16px;background:#fff;padding:16px;border-radius:12px;border:1px solid #e2e8f0;display:grid;gap:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong style="font-size:14px;">Hands-Free Voice Commands ("lens ...")</strong>
        <label style="display:flex;align-items:center;gap:6px;font-size:12px;">
          <input id="voice-enabled" type="checkbox" ${voiceSettings.enabled ? 'checked' : ''} />
          <span>Enable voice</span>
        </label>
      </div>
      <label style="display:grid;gap:4px;font-size:12px;">
        Microphone
        <select id="voice-mic" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;">
          <option value="">System default microphone</option>
          ${mics
            .map(
              (m) =>
                `<option value="${escapeHtml(m.deviceId)}" ${
                  m.deviceId === voiceSettings.deviceId ? 'selected' : ''
                }>${escapeHtml(m.label || m.deviceId)}</option>`,
            )
            .join('')}
        </select>
      </label>
      <div style="font-size:11px;color:#475569;">
        Recent recognized phrases:
        <span id="voice-phrases">${
          voiceSettings.recentPhrases.length > 0
            ? voiceSettings.recentPhrases.map(escapeHtml).join(' • ')
            : 'None yet'
        }</span>
      </div>
      <label style="display:flex;align-items:center;gap:6px;font-size:12px;border-top:1px solid #e2e8f0;padding-top:8px;">
        <input id="telemetry-enabled" type="checkbox" ${telemetryOn ? 'checked' : ''} />
        <span>Send anonymous crash reports (never includes tokens, URLs, transcripts, or images)</span>
      </label>
    </section>
  `;

  document.getElementById('telemetry-enabled')?.addEventListener('change', (e) => {
    const enabled = (e.target as HTMLInputElement).checked;
    void window.api.setTelemetryEnabled(enabled);
  });

  document.getElementById('voice-enabled')?.addEventListener('change', (e) => {
    const enabled = (e.target as HTMLInputElement).checked;
    void window.api.setVoiceSettings({ enabled });
  });

  document.getElementById('voice-mic')?.addEventListener('change', (e) => {
    const deviceId = (e.target as HTMLSelectElement).value;
    void window.api.setVoiceSettings({ deviceId });
  });

  document.getElementById('btn-copy-notice')?.addEventListener('click', () => {
    const notice =
      "Hi everyone, I'm recording this QA testing session with TestLens AI to capture bugs and evidence.";
    void navigator.clipboard.writeText(notice).then(() => {
      const el = document.getElementById('copy-status');
      if (el) el.textContent = 'Copied to clipboard';
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-resume-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset['resumeId'];
      if (id) void window.api.resumeUnfinishedSession(id).then(() => render());
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-discard-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset['discardId'];
      if (id) void window.api.discardUnfinishedSession(id).then(() => render());
    });
  });

  document.getElementById('btn-signin')?.addEventListener('click', () => {
    void window.api.signIn();
  });

  document.getElementById('btn-signout')?.addEventListener('click', () => {
    void window.api.signOut().then(() => render());
  });

  document.querySelectorAll<HTMLButtonElement>('[data-source-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedSourceId = btn.dataset['sourceId'] ?? '';
      window.addEventListener('error', (event) => {
        void window.api.reportTelemetryError({
          message: event.message || 'Renderer error',
          stack: event.error instanceof Error ? event.error.stack : undefined,
        });
      });

      void render();
    });
  });

  document.getElementById('start-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = (document.getElementById('input-title') as HTMLInputElement).value;
    const meetingUrl = (document.getElementById('input-url') as HTMLInputElement).value;
    const projectId = (document.getElementById('select-project') as HTMLSelectElement).value;
    const consentConfirmed = (document.getElementById('input-consent') as HTMLInputElement).checked;
    const errorEl = document.getElementById('form-error');

    const payload = prefilledSessionId
      ? {
          sessionId: prefilledSessionId,
          title,
          meetingUrl,
          sourceId: selectedSourceId,
        }
      : {
          title,
          meetingUrl,
          projectId: projectId || undefined,
          consentConfirmed: consentConfirmed as true,
          sourceId: selectedSourceId,
        };

    void window.api.startSession(payload).catch((err: unknown) => {
      if (errorEl) {
        errorEl.textContent = err instanceof Error ? err.message : 'Failed to start session';
        errorEl.style.display = 'block';
      }
    });
  });
}

window.api.onAuthChanged(() => {
  window.addEventListener('error', (event) => {
    void window.api.reportTelemetryError({
      message: event.message || 'Renderer error',
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  void render();
});

window.api.onVoicePhrasesUpdated((phrases) => {
  const el = document.getElementById('voice-phrases');
  if (el) {
    el.textContent = phrases.length > 0 ? phrases.join(' • ') : 'None yet';
  }
});

window.api.onDeepLinkStart(({ sessionId }) => {
  prefilledSessionId = sessionId;
  void window.api
    .getSession(sessionId)
    .then((session) => {
      const titleInput = document.getElementById('input-title') as HTMLInputElement | null;
      const urlInput = document.getElementById('input-url') as HTMLInputElement | null;
      if (titleInput) titleInput.value = session.title;
      if (urlInput) urlInput.value = session.meeting_url;
    })
    .catch(() => undefined);
});

window.addEventListener('error', (event) => {
  void window.api.reportTelemetryError({
    message: event.message || 'Renderer error',
    stack: event.error instanceof Error ? event.error.stack : undefined,
  });
});

void render();

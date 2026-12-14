const toggle = document.getElementById('dev-mode-toggle') as HTMLInputElement;
const confirmBar = document.getElementById('confirm-bar') as HTMLDivElement;
const confirmBtn = document.getElementById('confirm-enable') as HTMLButtonElement;
const statusEl = document.getElementById('desktop-status') as HTMLDivElement;
const checkBtn = document.getElementById('check-btn') as HTMLButtonElement;
const versionEl = document.getElementById('version-label') as HTMLParagraphElement;

async function refreshConnection() {
  statusEl.textContent = 'Checking...';
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'GET_STATUS' })) as {
      connected?: boolean;
    };
    statusEl.textContent = res?.connected
      ? 'Connected to TestLens AI Desktop'
      : 'Desktop app not detected';
  } catch {
    statusEl.textContent = 'Desktop app not detected';
  }
}

async function init() {
  const manifest = chrome.runtime.getManifest();
  versionEl.textContent = `Version ${manifest.version}`;

  const stored = await chrome.storage.local.get(['devMode']);
  toggle.checked = Boolean(stored['devMode']);
  await refreshConnection();
}

toggle.addEventListener('change', async () => {
  if (toggle.checked) {
    // Require explicit acknowledgment of the privacy explainer before enabling
    toggle.checked = false;
    confirmBar.style.display = 'block';
  } else {
    confirmBar.style.display = 'none';
    await chrome.storage.local.set({ devMode: false });
  }
});

confirmBtn.addEventListener('click', async () => {
  await chrome.storage.local.set({ devMode: true });
  toggle.checked = true;
  confirmBar.style.display = 'none';
});

checkBtn.addEventListener('click', () => {
  void refreshConnection();
});

void init();

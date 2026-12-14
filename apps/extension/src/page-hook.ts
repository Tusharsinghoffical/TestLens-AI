(() => {
  const win = window as unknown as {
    __testlensPageHookInstalled?: boolean;
    __testlensDevMode?: boolean;
  };
  if (win.__testlensPageHookInstalled) return;
  win.__testlensPageHookInstalled = true;
  win.__testlensDevMode = false;

  const post = (type: string, detail: Record<string, unknown> = {}) => {
    window.postMessage({ source: 'testlens-page-hook', type, ...detail }, '*');
  };

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') return;
    const data = event.data as { source?: string; type?: string; enabled?: boolean };
    if (data.source === 'testlens-content' && data.type === 'SET_DEV_MODE') {
      win.__testlensDevMode = Boolean(data.enabled);
    }
  });

  // 1. Detect getDisplayMedia usage in the meeting tab
  if (navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
    const originalGetDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getDisplayMedia = async (constraints?: DisplayMediaStreamOptions) => {
      const stream = await originalGetDisplayMedia(constraints);
      post('DISPLAY_MEDIA_STARTED');
      const tracks = stream.getVideoTracks();
      for (const track of tracks) {
        track.addEventListener('ended', () => {
          post('DISPLAY_MEDIA_ENDED');
        });
      }
      return stream;
    };
  }

  // 2. Optional Developer Mode: console.error + failed fetch (>= 400), stripped of headers/cookies/bodies
  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    origConsoleError(...args);
    if (!win.__testlensDevMode) return;
    const message = args
      .map((a) => (a instanceof Error ? a.message : String(a)))
      .join(' ')
      .slice(0, 500);
    post('DEV_CONSOLE_EVENT', {
      event: {
        kind: 'console',
        level: 'error',
        message,
        pathname: window.location.pathname,
        timestampMs: Date.now(),
      },
    });
  };

  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await origFetch(input, init);
    if (win.__testlensDevMode && res.status >= 400) {
      const rawUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      let pathname = '/';
      try {
        pathname = new URL(rawUrl, window.location.origin).pathname;
      } catch {
        pathname = '/';
      }
      post('DEV_CONSOLE_EVENT', {
        event: {
          kind: 'console',
          level: 'network',
          message: `HTTP ${res.status} on ${pathname}`,
          pathname,
          status: res.status,
          timestampMs: Date.now(),
        },
      });
    }
    return res;
  };
})();

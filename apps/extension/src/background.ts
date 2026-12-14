export const EXTENSION_NAME = 'TestLens AI';
export const NATIVE_HOST_NAME = 'com.testlens.desktop';

export interface ExtensionMessage {
  type:
    'GET_STATUS' | 'DESKTOP_COMMAND' | 'CAPTURE_TAB_SCREENSHOT' | 'SHARING_STATE' | 'CONSOLE_EVENT';
  action?: 'pause' | 'resume' | 'mute' | 'unmute';
  sharing?: boolean;
  dataUrl?: string;
  event?: {
    kind: 'console';
    level: 'error' | 'network';
    message: string;
    pathname: string;
    status?: number;
    timestampMs: number;
  };
}

export interface NativeBridgeResponse {
  ok: boolean;
  desktopConnected: boolean;
  error?: string;
}

export async function sendToDesktop(
  payload: Record<string, unknown>,
): Promise<NativeBridgeResponse> {
  try {
    const response = (await chrome.runtime.sendNativeMessage(NATIVE_HOST_NAME, payload)) as
      NativeBridgeResponse | undefined;
    if (response && typeof response.desktopConnected === 'boolean') {
      return response;
    }
    return { ok: true, desktopConnected: true };
  } catch (err) {
    return {
      ok: false,
      desktopConnected: false,
      error: err instanceof Error ? err.message : 'Native host unavailable',
    };
  }
}

export function sanitizeConsolePathname(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, 'https://localhost');
    return parsed.pathname;
  } catch {
    return '/';
  }
}

async function handleMessage(
  msg: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  if (msg.type === 'GET_STATUS') {
    const native = await sendToDesktop({ type: 'ping' });
    const stored = await chrome.storage.local.get(['devMode']);
    return {
      connected: native.desktopConnected,
      devMode: Boolean(stored['devMode']),
    };
  }

  if (msg.type === 'DESKTOP_COMMAND') {
    return sendToDesktop({ type: 'command', action: msg.action });
  }

  if (msg.type === 'SHARING_STATE') {
    return sendToDesktop({ type: 'sharing_state', sharing: Boolean(msg.sharing) });
  }

  if (msg.type === 'CAPTURE_TAB_SCREENSHOT') {
    const windowId = sender.tab?.windowId;
    if (windowId === undefined) {
      return { ok: false, error: 'Missing tab windowId' };
    }
    const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
    if (msg.dataUrl) {
      await sendToDesktop({ type: 'screenshot', dataUrl: msg.dataUrl });
      return { ok: true, dataUrl: msg.dataUrl };
    }
    return { ok: true, dataUrl };
  }

  if (msg.type === 'CONSOLE_EVENT' && msg.event) {
    const stored = await chrome.storage.local.get(['devMode']);
    if (!stored['devMode']) {
      return { ok: false, ignored: true };
    }
    // Strip query strings, headers, cookies, and bodies before forwarding
    const sanitized = {
      kind: 'console' as const,
      level: msg.event.level,
      message: msg.event.message.slice(0, 500),
      pathname: sanitizeConsolePathname(msg.event.pathname),
      status: msg.event.status,
      timestampMs: msg.event.timestampMs,
    };
    return sendToDesktop({ type: 'console_event', event: sanitized });
  }

  return { ok: false, error: 'Unknown message type' };
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg: ExtensionMessage, sender, sendResponse) => {
    void handleMessage(msg, sender)
      .then(sendResponse)
      .catch((err: unknown) => {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Background error',
        });
      });
    return true;
  });
}

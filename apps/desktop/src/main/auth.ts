import { safeStorage } from 'electron';
import crypto from 'node:crypto';
import { openSafeExternalUrl } from './security';

const SERVICE_NAME = 'TestLensAI';
const ACCOUNT_NAME = 'refresh_token';

interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAtSec: number;
  email: string | null;
}

let currentSession: AuthSession | null = null;
let pendingVerifier: string | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let encryptedFallbackToken: Buffer | null = null;

async function getKeytar() {
  try {
    const mod = await import('keytar');
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

async function saveRefreshToken(token: string): Promise<void> {
  const keytar = await getKeytar();
  if (keytar) {
    try {
      await keytar.setPassword(SERVICE_NAME, ACCOUNT_NAME, token);
      return;
    } catch {
      // Fall through to Electron safeStorage if system keychain daemon is unavailable
    }
  }
  if (safeStorage.isEncryptionAvailable()) {
    encryptedFallbackToken = safeStorage.encryptString(token);
  }
}

async function loadRefreshToken(): Promise<string | null> {
  const keytar = await getKeytar();
  if (keytar) {
    try {
      const token = await keytar.getPassword(SERVICE_NAME, ACCOUNT_NAME);
      if (token) return token;
    } catch {
      // Ignore
    }
  }
  if (encryptedFallbackToken && safeStorage.isEncryptionAvailable()) {
    return safeStorage.decryptString(encryptedFallbackToken);
  }
  return null;
}

async function clearRefreshToken(): Promise<void> {
  const keytar = await getKeytar();
  if (keytar) {
    try {
      await keytar.deletePassword(SERVICE_NAME, ACCOUNT_NAME);
    } catch {
      // Ignore
    }
  }
  encryptedFallbackToken = null;
}

export function generateCodeVerifier(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function generateCodeChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

export function getWebUrl(): string {
  return (process.env['WEB_URL'] || 'http://localhost:3000').replace(/\/+$/, '');
}

export async function startDesktopSignIn(): Promise<void> {
  const verifier = generateCodeVerifier();
  const challenge = generateCodeChallenge(verifier);
  pendingVerifier = verifier;

  const url = `${getWebUrl()}/login?client=desktop&challenge=${encodeURIComponent(challenge)}`;
  await openSafeExternalUrl(url);
}

function scheduleAutoRefresh(expiresAtSec: number): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
  }
  const msUntilRefresh = Math.max(5_000, expiresAtSec * 1000 - Date.now() - 60_000);
  refreshTimer = setTimeout(() => {
    void refreshSession();
  }, msUntilRefresh);
}

export async function handleAuthCallback(code: string): Promise<AuthSession> {
  const supabaseUrl = process.env['NEXT_PUBLIC_SUPABASE_URL'];
  const supabaseAnonKey = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'];

  if (supabaseUrl && supabaseAnonKey && pendingVerifier) {
    const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=pkce`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({
        auth_code: code,
        code_verifier: pendingVerifier,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        access_token: string;
        refresh_token: string;
        expires_in: number;
        user?: { email?: string };
      };
      pendingVerifier = null;
      const expiresAtSec = Math.floor(Date.now() / 1000) + (data.expires_in || 3600);
      currentSession = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAtSec,
        email: data.user?.email ?? null,
      };
      await saveRefreshToken(data.refresh_token);
      scheduleAutoRefresh(expiresAtSec);
      return currentSession;
    }

    pendingVerifier = null;
    throw new Error(`PKCE token exchange failed (${res.status})`);
  }

  pendingVerifier = null;
  if (process.env['NODE_ENV'] !== 'test') {
    throw new Error('PKCE auth verifier missing or Supabase auth unconfigured');
  }

  const expiresAtSec = Math.floor(Date.now() / 1000) + 3600;
  currentSession = {
    accessToken: code,
    refreshToken: code,
    expiresAtSec,
    email: null,
  };
  await saveRefreshToken(code);
  scheduleAutoRefresh(expiresAtSec);
  return currentSession;
}

export async function refreshSession(): Promise<boolean> {
  const token = currentSession?.refreshToken ?? (await loadRefreshToken());
  const supabaseUrl = process.env['NEXT_PUBLIC_SUPABASE_URL'];
  const supabaseAnonKey = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'];

  if (!token || !supabaseUrl || !supabaseAnonKey) {
    return false;
  }

  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: supabaseAnonKey,
    },
    body: JSON.stringify({ refresh_token: token }),
  });

  if (!res.ok) {
    return false;
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    user?: { email?: string };
  };

  const expiresAtSec = Math.floor(Date.now() / 1000) + (data.expires_in || 3600);
  currentSession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAtSec,
    email: data.user?.email ?? currentSession?.email ?? null,
  };
  await saveRefreshToken(data.refresh_token);
  scheduleAutoRefresh(expiresAtSec);
  return true;
}

export function getAuthStatus(): { signedIn: boolean; email: string | null } {
  return {
    signedIn: Boolean(currentSession?.accessToken),
    email: currentSession?.email ?? null,
  };
}

export function getAccessToken(): string | null {
  return currentSession?.accessToken ?? null;
}

export async function signOutDesktop(): Promise<void> {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  currentSession = null;
  pendingVerifier = null;
  await clearRefreshToken();
}

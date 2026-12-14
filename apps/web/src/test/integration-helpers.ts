import { createClient } from '@supabase/supabase-js';

export type TestRole = 'admin' | 'tester';

const TEST_ACCOUNTS: Record<TestRole, { email: string; password: string }> = {
  admin: {
    email: process.env['TEST_ADMIN_EMAIL'] ?? 'admin@testlens.local',
    password: process.env['TEST_ADMIN_PASSWORD'] ?? 'TestLensAdmin123!',
  },
  tester: {
    email: process.env['TEST_TESTER_EMAIL'] ?? 'tester@testlens.local',
    password: process.env['TEST_TESTER_PASSWORD'] ?? 'TestLensTester123!',
  },
};

export async function signInAs(role: TestRole): Promise<{ accessToken: string; userId: string }> {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? 'http://127.0.0.1:54321';
  const anonKey = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] ?? '';
  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const creds = TEST_ACCOUNTS[role];
  const { data, error } = await supabase.auth.signInWithPassword({
    email: creds.email,
    password: creds.password,
  });
  if (error || !data.session || !data.user) {
    throw new Error(`signInAs(${role}) failed: ${error?.message ?? 'missing session'}`);
  }

  return {
    accessToken: data.session.access_token,
    userId: data.user.id,
  };
}

export async function api<T = unknown>(
  path: string,
  opts: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
): Promise<{ status: number; json: T }> {
  const baseUrl = (process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://127.0.0.1:3000').replace(
    /\/+$/,
    '',
  );
  const headers: Record<string, string> = {
    origin: baseUrl,
  };
  if (opts.token) {
    headers['authorization'] = `Bearer ${opts.token}`;
  }
  if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  const json = (await res.json()) as T;
  return { status: res.status, json };
}

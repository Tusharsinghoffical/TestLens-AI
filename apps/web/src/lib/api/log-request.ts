import { createAdminClient } from '@/lib/supabase/admin';

export interface ApiLogEntry {
  requestId: string;
  orgId: string | null;
  userId: string | null;
  method: string;
  path: string;
  statusCode: number;
  latencyMs: number;
}

export function sanitizePathForLog(rawUrl: string): string {
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return rawUrl.split('?')[0] ?? '/';
  }
}

export async function logRequest(entry: ApiLogEntry): Promise<void> {
  try {
    console.info(
      JSON.stringify({
        level: 'info',
        type: 'api_request',
        requestId: entry.requestId,
        method: entry.method,
        path: entry.path,
        statusCode: entry.statusCode,
        latencyMs: Math.max(0, Math.round(entry.latencyMs)),
      }),
    );

    const admin = createAdminClient();
    await admin.from('api_logs').insert({
      request_id: entry.requestId,
      org_id: entry.orgId,
      user_id: entry.userId,
      method: entry.method,
      path: entry.path,
      status_code: entry.statusCode,
      latency_ms: Math.max(0, Math.round(entry.latencyMs)),
    });
  } catch {
    // Logging must never break an API response.
  }
}

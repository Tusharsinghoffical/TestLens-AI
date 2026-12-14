import { redactPayload, redactString } from '@/lib/observability/redact';
import { createAdminClient } from '@/lib/supabase/admin';

export interface ErrorLogContext {
  source?: 'web' | 'edge' | 'desktop' | 'extension';
  orgId?: string | null;
  userId?: string | null;
  sessionId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function logError(err: unknown, ctx: ErrorLogContext = {}): Promise<void> {
  try {
    const rawMessage = err instanceof Error ? err.message : String(err);
    const rawStack = err instanceof Error ? err.stack : undefined;
    const message = redactString(rawMessage).slice(0, 1000);
    const stack = rawStack ? redactString(rawStack).slice(0, 4000) : null;
    const metadata = (redactPayload(ctx.metadata ?? {}) ?? {}) as Record<string, unknown>;

    console.error(
      JSON.stringify({
        level: 'error',
        source: ctx.source ?? 'web',
        message,
        orgId: ctx.orgId ?? null,
        sessionId: ctx.sessionId ?? null,
        ts: new Date().toISOString(),
      }),
    );

    const admin = createAdminClient();
    await admin.from('error_events').insert({
      source: ctx.source ?? 'web',
      org_id: ctx.orgId ?? null,
      user_id: ctx.userId ?? null,
      session_id: ctx.sessionId ?? null,
      message,
      stack,
      metadata,
    });
  } catch {
    // Fire-and-forget: logging must never throw.
  }
}

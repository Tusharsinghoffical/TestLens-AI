import { z } from 'zod';
import { AppError, registerAssetSchema } from '@testlens/shared';
import { route } from '@/lib/api/handler';

const uuidSchema = z.string().uuid('Invalid session id');

export const POST = route(
  {
    bodySchema: registerAssetSchema,
  },
  async ({ supabase, params, body }) => {
    const sessionId = uuidSchema.parse(params['id']);

    // Verify session visibility via RLS before inserting.
    const { data: session, error: sessionErr } = await supabase
      .from('sessions')
      .select('id, org_id')
      .eq('id', sessionId)
      .single<{ id: string; org_id: string }>();

    if (sessionErr || !session) {
      throw new AppError('NOT_FOUND', 'Session not found');
    }

    // Enforce org storage_quota_mb when sizeBytes is provided
    if (body.sizeBytes && body.sizeBytes > 0) {
      const [{ data: org }, { data: usedBytes }] = await Promise.all([
        supabase
          .from('organizations')
          .select('storage_quota_mb')
          .eq('id', session.org_id)
          .maybeSingle<{ storage_quota_mb?: number }>(),
        supabase.rpc('get_org_storage_bytes', { p_org_id: session.org_id }),
      ]);

      const quotaBytes = (org?.storage_quota_mb ?? 1024) * 1024 * 1024;
      const currentBytes = typeof usedBytes === 'number' ? usedBytes : 0;
      if (currentBytes + body.sizeBytes > quotaBytes) {
        throw new AppError(
          'PAYLOAD_TOO_LARGE',
          `Organization storage quota (${org?.storage_quota_mb ?? 1024} MB) exceeded`,
        );
      }
    }

    const { data, error } = await supabase
      .from('session_assets')
      .insert({
        session_id: session.id,
        org_id: session.org_id,
        kind: body.kind,
        storage_path: body.storagePath,
        mime_type: body.mimeType ?? null,
        size_bytes: body.sizeBytes ?? null,
        offset_ms: body.offsetMs,
        duration_ms: body.durationMs ?? null,
        label: body.label ?? null,
        metadata: body.metadata,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError('FORBIDDEN', error?.message ?? 'Failed to register asset');
    }

    return data;
  },
);

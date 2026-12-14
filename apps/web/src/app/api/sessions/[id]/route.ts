import { z } from 'zod';
import { AppError, sessionStatusSchema, type AssetKind } from '@testlens/shared';
import { route } from '@/lib/api/handler';
import { createAdminClient } from '@/lib/supabase/admin';

const uuidSchema = z.string().uuid('Invalid session id');

const patchSessionSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    status: sessionStatusSchema.optional(),
    startedAt: z.string().datetime().optional(),
    endedAt: z.string().datetime().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'At least one field must be provided');

function bucketForKind(kind: AssetKind): 'recordings' | 'screenshots' | 'reports' {
  if (kind === 'screenshot' || kind === 'keyframe') {
    return 'screenshots';
  }
  if (kind === 'report_pdf') {
    return 'reports';
  }
  return 'recordings';
}

export const GET = route({}, async ({ supabase, params }) => {
  const sessionId = uuidSchema.parse(params['id']);

  const { data, error } = await supabase.from('sessions').select('*').eq('id', sessionId).single();

  if (error || !data) {
    throw new AppError('NOT_FOUND', 'Session not found');
  }

  return data;
});

export const PATCH = route(
  {
    bodySchema: patchSessionSchema,
  },
  async ({ supabase, params, body }) => {
    const sessionId = uuidSchema.parse(params['id']);

    const updates: Record<string, unknown> = {};
    if (body.title !== undefined) updates['title'] = body.title;
    if (body.status !== undefined) updates['status'] = body.status;
    if (body.startedAt !== undefined) updates['started_at'] = body.startedAt;
    if (body.endedAt !== undefined) updates['ended_at'] = body.endedAt;

    const { data, error } = await supabase
      .from('sessions')
      .update(updates)
      .eq('id', sessionId)
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError('NOT_FOUND', 'Session not found or not updatable');
    }

    return data;
  },
);

export const DELETE = route({}, async ({ supabase, user, params }) => {
  const sessionId = uuidSchema.parse(params['id']);

  // Verify access via user-scoped client (RLS applies).
  const { data: session, error: sessionErr } = await supabase
    .from('sessions')
    .select('id, org_id, title')
    .eq('id', sessionId)
    .single<{ id: string; org_id: string; title: string }>();

  if (sessionErr || !session) {
    throw new AppError('NOT_FOUND', 'Session not found');
  }

  const { data: assets } = await supabase
    .from('session_assets')
    .select('kind, storage_path')
    .eq('session_id', sessionId)
    .returns<Array<{ kind: AssetKind; storage_path: string }>>();

  const { error: deleteErr } = await supabase.from('sessions').delete().eq('id', sessionId);
  if (deleteErr) {
    throw new AppError('FORBIDDEN', 'Unable to delete session');
  }

  const admin = createAdminClient();

  if (assets && assets.length > 0) {
    const byBucket = new Map<'recordings' | 'screenshots' | 'reports', string[]>();
    for (const asset of assets) {
      const bucket = bucketForKind(asset.kind);
      const list = byBucket.get(bucket) ?? [];
      list.push(asset.storage_path);
      byBucket.set(bucket, list);
    }

    await Promise.all(
      Array.from(byBucket.entries()).map(([bucket, paths]) =>
        admin.storage.from(bucket).remove(paths),
      ),
    );
  }

  await admin.from('audit_logs').insert({
    org_id: session.org_id,
    actor_id: user?.id ?? null,
    action: 'session.delete',
    target_type: 'session',
    target_id: session.id,
    metadata: { title: session.title, deleted_assets: assets?.length ?? 0 },
  });

  return { id: sessionId, deleted: true };
});

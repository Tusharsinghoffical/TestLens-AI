import { constantTimeEqual } from '../_shared/auth.ts';
import { handleCors, jsonErr, jsonOk } from '../_shared/cors.ts';
import { createServiceClient } from '../_shared/supabase.ts';

function bucketForKind(kind: string): 'recordings' | 'screenshots' | 'reports' {
  if (kind === 'screenshot' || kind === 'keyframe') return 'screenshots';
  if (kind === 'report_pdf') return 'reports';
  return 'recordings';
}

const MEDIA_ONLY_KINDS = ['recording', 'analysis_video', 'audio_chunk', 'keyframe'];

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const expectedSecret = Deno.env.get('WORKER_SECRET');
  const providedSecret = req.headers.get('x-worker-secret');
  if (!constantTimeEqual(providedSecret, expectedSecret)) {
    return jsonErr('UNAUTHORIZED', 'Invalid worker secret', 401);
  }

  const supabase = createServiceClient();
  const nowIso = new Date().toISOString();

  // 1. Hard-delete sessions past delete_after
  const { data: expiredSessions, error } = await supabase
    .from('sessions')
    .select('id, org_id')
    .lte('delete_after', nowIso)
    .limit(50);

  if (error) {
    return jsonErr('INTERNAL_ERROR', error.message, 500);
  }

  let deletedCount = 0;

  for (const session of expiredSessions ?? []) {
    const { data: assets } = await supabase
      .from('session_assets')
      .select('kind, storage_path')
      .eq('session_id', session.id);

    const byBucket = new Map<'recordings' | 'screenshots' | 'reports', string[]>();
    for (const asset of assets ?? []) {
      const bucket = bucketForKind(asset.kind);
      const list = byBucket.get(bucket) ?? [];
      list.push(asset.storage_path);
      byBucket.set(bucket, list);
    }

    for (const [bucket, paths] of byBucket.entries()) {
      if (paths.length > 0) {
        await supabase.storage.from(bucket).remove(paths);
      }
    }

    const { error: delErr } = await supabase.from('sessions').delete().eq('id', session.id);
    if (!delErr) {
      deletedCount += 1;
    }
  }

  // 2. For orgs with delete_media_after_report=true, remove video/audio/keyframes on completed sessions
  const { data: mediaOrgs } = await supabase
    .from('organizations')
    .select('id')
    .eq('delete_media_after_report', true);

  let strippedMediaCount = 0;
  for (const org of mediaOrgs ?? []) {
    const { data: completedSessions } = await supabase
      .from('sessions')
      .select('id')
      .eq('org_id', org.id)
      .eq('status', 'completed')
      .limit(50);

    for (const sess of completedSessions ?? []) {
      const { data: mediaAssets } = await supabase
        .from('session_assets')
        .select('id, kind, storage_path')
        .eq('session_id', sess.id)
        .in('kind', MEDIA_ONLY_KINDS);

      if (!mediaAssets || mediaAssets.length === 0) continue;

      const byBucket = new Map<'recordings' | 'screenshots' | 'reports', string[]>();
      for (const asset of mediaAssets) {
        const bucket = bucketForKind(asset.kind);
        const list = byBucket.get(bucket) ?? [];
        list.push(asset.storage_path);
        byBucket.set(bucket, list);
      }

      for (const [bucket, paths] of byBucket.entries()) {
        if (paths.length > 0) {
          await supabase.storage.from(bucket).remove(paths);
        }
      }

      await supabase
        .from('session_assets')
        .delete()
        .in(
          'id',
          mediaAssets.map((a: { id: string }) => a.id),
        );
      strippedMediaCount += 1;
    }
  }

  return jsonOk({ purgedSessions: deletedCount, strippedMediaSessions: strippedMediaCount });
});

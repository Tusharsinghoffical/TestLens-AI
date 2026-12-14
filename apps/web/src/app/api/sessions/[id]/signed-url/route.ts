import { z } from 'zod';
import { AppError, type AssetKind } from '@testlens/shared';
import { route } from '@/lib/api/handler';

const uuidSchema = z.string().uuid('Invalid session id');

const signedUrlQuerySchema = z.object({
  assetId: z.string().uuid('assetId must be a valid UUID'),
});

function bucketForKind(kind: AssetKind): 'recordings' | 'screenshots' | 'reports' {
  if (kind === 'screenshot' || kind === 'keyframe') {
    return 'screenshots';
  }
  if (kind === 'report_pdf') {
    return 'reports';
  }
  return 'recordings';
}

export const GET = route(
  {
    querySchema: signedUrlQuerySchema,
  },
  async ({ supabase, params, query }) => {
    const sessionId = uuidSchema.parse(params['id']);

    // RLS-proved lookup via user-scoped client.
    const { data: asset, error: assetErr } = await supabase
      .from('session_assets')
      .select('id, session_id, kind, storage_path')
      .eq('id', query.assetId)
      .eq('session_id', sessionId)
      .single<{ id: string; session_id: string; kind: AssetKind; storage_path: string }>();

    if (assetErr || !asset) {
      throw new AppError('NOT_FOUND', 'Asset not found');
    }

    const bucket = bucketForKind(asset.kind);
    const { data: signed, error: signErr } = await supabase.storage
      .from(bucket)
      .createSignedUrl(asset.storage_path, 300);

    if (signErr || !signed) {
      throw new AppError('INTERNAL_ERROR', 'Failed to create signed URL');
    }

    return {
      signedUrl: signed.signedUrl,
      expiresInSec: 300,
    };
  },
);

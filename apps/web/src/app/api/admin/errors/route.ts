import { z } from 'zod';
import { AppError } from '@testlens/shared';
import { route } from '@/lib/api/handler';

const errorsQuerySchema = z.object({
  source: z.enum(['web', 'edge', 'desktop', 'extension']).optional(),
});

export const GET = route(
  {
    roles: ['admin'],
    querySchema: errorsQuerySchema,
  },
  async ({ supabase, membership, query }) => {
    if (!membership) throw new AppError('FORBIDDEN', 'Admin membership required');

    let q = supabase
      .from('error_events')
      .select('*')
      .eq('org_id', membership.orgId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (query.source) {
      q = q.eq('source', query.source);
    }

    const { data, error } = await q;
    if (error) {
      throw new AppError('INTERNAL_ERROR', 'Failed to load error events');
    }

    return data ?? [];
  },
);

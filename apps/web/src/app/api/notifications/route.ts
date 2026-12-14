import { z } from 'zod';
import { AppError } from '@testlens/shared';
import { route } from '@/lib/api/handler';

const markReadSchema = z.object({
  id: z.string().uuid().optional(),
  markAll: z.boolean().optional(),
});

export const GET = route({}, async ({ supabase, user }) => {
  if (!user) throw new AppError('UNAUTHORIZED', 'Authentication required');

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) {
    throw new AppError('INTERNAL_ERROR', 'Failed to load notifications');
  }

  return data ?? [];
});

export const PATCH = route(
  {
    bodySchema: markReadSchema,
  },
  async ({ supabase, user, body }) => {
    if (!user) throw new AppError('UNAUTHORIZED', 'Authentication required');

    const nowIso = new Date().toISOString();
    let q = supabase.from('notifications').update({ read_at: nowIso }).eq('user_id', user.id);

    if (body.id) {
      q = q.eq('id', body.id);
    } else if (!body.markAll) {
      throw new AppError('VALIDATION_ERROR', 'Provide id or markAll');
    } else {
      q = q.is('read_at', null);
    }

    const { error } = await q;
    if (error) {
      throw new AppError('INTERNAL_ERROR', 'Failed to mark notifications read');
    }

    return { ok: true };
  },
);

import { z } from 'zod';
import { AppError, issueUpdateSchema } from '@testlens/shared';
import { route } from '@/lib/api/handler';

const uuidSchema = z.string().uuid('Invalid issue id');

export const PATCH = route(
  {
    bodySchema: issueUpdateSchema,
  },
  async ({ supabase, params, body }) => {
    const issueId = uuidSchema.parse(params['id']);

    const { data, error } = await supabase
      .from('issues')
      .update({ status: body.status })
      .eq('id', issueId)
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError('NOT_FOUND', 'Issue not found');
    }

    return data;
  },
);

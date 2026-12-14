import { z } from 'zod';
import { AppError } from '@testlens/shared';
import { route } from '@/lib/api/handler';

const profilePatchSchema = z.object({
  fullName: z.string().trim().max(120).optional(),
  notificationPreferences: z
    .object({
      report_ready: z.boolean(),
      analysis_failed: z.boolean(),
      budget_warning: z.boolean(),
      email_enabled: z.boolean(),
    })
    .optional(),
});

export const GET = route({}, async ({ supabase, user }) => {
  if (!user) throw new AppError('UNAUTHORIZED', 'Authentication required');

  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, notification_preferences')
    .eq('id', user.id)
    .single();

  if (error || !data) {
    throw new AppError('NOT_FOUND', 'Profile not found');
  }

  return data;
});

export const PATCH = route(
  {
    bodySchema: profilePatchSchema,
  },
  async ({ supabase, user, body }) => {
    if (!user) throw new AppError('UNAUTHORIZED', 'Authentication required');

    const updates: Record<string, unknown> = {};
    if (body.fullName !== undefined) updates['full_name'] = body.fullName;
    if (body.notificationPreferences !== undefined) {
      updates['notification_preferences'] = body.notificationPreferences;
    }

    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id)
      .select('id, email, full_name, notification_preferences')
      .single();

    if (error || !data) {
      throw new AppError('INTERNAL_ERROR', 'Failed to update profile');
    }

    return data;
  },
);

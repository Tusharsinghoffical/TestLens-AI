import { z } from 'zod';
import { AppError } from '@testlens/shared';
import { route } from '@/lib/api/handler';

const createProjectSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required').max(120),
  description: z.string().trim().max(500).optional(),
});

export const GET = route({}, async ({ supabase, membership }) => {
  if (!membership) {
    throw new AppError('FORBIDDEN', 'Organization membership required');
  }

  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('org_id', membership.orgId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new AppError('INTERNAL_ERROR', 'Failed to load projects');
  }

  return data ?? [];
});

export const POST = route(
  {
    roles: ['admin'],
    bodySchema: createProjectSchema,
  },
  async ({ supabase, user, membership, body }) => {
    if (!user || !membership) {
      throw new AppError('FORBIDDEN', 'Admin membership required');
    }

    const { data, error } = await supabase
      .from('projects')
      .insert({
        org_id: membership.orgId,
        name: body.name,
        description: body.description ?? null,
        created_by: user.id,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError('FORBIDDEN', error?.message ?? 'Failed to create project');
    }

    return data;
  },
);

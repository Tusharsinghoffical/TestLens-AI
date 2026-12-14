import { z } from 'zod';
import { AppError } from '@testlens/shared';
import { route } from '@/lib/api/handler';

const uuidSchema = z.string().uuid('Invalid project id');

const updateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');

export const PATCH = route(
  {
    roles: ['admin'],
    bodySchema: updateProjectSchema,
  },
  async ({ supabase, params, body }) => {
    const projectId = uuidSchema.parse(params['id']);

    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates['name'] = body.name;
    if (body.description !== undefined) updates['description'] = body.description;

    const { data, error } = await supabase
      .from('projects')
      .update(updates)
      .eq('id', projectId)
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError('NOT_FOUND', 'Project not found');
    }

    return data;
  },
);

import { z } from 'zod';
import { AppError, orgRoleSchema } from '@testlens/shared';
import { writeAuditLog } from '@/lib/api/audit';
import { route } from '@/lib/api/handler';

const uuidSchema = z.string().uuid('Invalid membership id');

const updateMemberSchema = z.object({
  role: orgRoleSchema,
});

function mapLastAdminError(message: string): AppError {
  if (message.toLowerCase().includes('last admin')) {
    return new AppError(
      'CONFLICT',
      'Cannot remove or demote the last admin of the organization. Assign another admin first.',
    );
  }
  return new AppError('FORBIDDEN', message);
}

export const PATCH = route(
  {
    roles: ['admin'],
    bodySchema: updateMemberSchema,
  },
  async ({ supabase, user, membership, params, body }) => {
    if (!user || !membership) throw new AppError('FORBIDDEN', 'Admin membership required');
    const membershipId = uuidSchema.parse(params['id']);

    const { data, error } = await supabase
      .from('memberships')
      .update({ role: body.role })
      .eq('id', membershipId)
      .eq('org_id', membership.orgId)
      .select('*')
      .single();

    if (error) {
      throw mapLastAdminError(error.message);
    }
    if (!data) {
      throw new AppError('NOT_FOUND', 'Member not found');
    }

    await writeAuditLog({
      orgId: membership.orgId,
      actorId: user.id,
      action: 'member.role_update',
      targetType: 'membership',
      targetId: membershipId,
      metadata: { role: body.role },
    });

    return data;
  },
);

export const DELETE = route(
  {
    roles: ['admin'],
  },
  async ({ supabase, user, membership, params }) => {
    if (!user || !membership) throw new AppError('FORBIDDEN', 'Admin membership required');
    const membershipId = uuidSchema.parse(params['id']);

    const { error } = await supabase
      .from('memberships')
      .delete()
      .eq('id', membershipId)
      .eq('org_id', membership.orgId);

    if (error) {
      throw mapLastAdminError(error.message);
    }

    await writeAuditLog({
      orgId: membership.orgId,
      actorId: user.id,
      action: 'member.remove',
      targetType: 'membership',
      targetId: membershipId,
    });

    return { id: membershipId, removed: true };
  },
);

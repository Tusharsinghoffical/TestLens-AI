import { z } from 'zod';
import { AppError, orgRoleSchema } from '@testlens/shared';
import { writeAuditLog } from '@/lib/api/audit';
import { route } from '@/lib/api/handler';
import { createAdminClient } from '@/lib/supabase/admin';

const inviteMemberSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  role: orgRoleSchema.default('tester'),
});

interface MemberRow {
  id: string;
  org_id: string;
  user_id: string;
  role: 'admin' | 'tester';
  created_at: string;
  profiles: {
    email: string | null;
    full_name: string | null;
  } | null;
}

export const GET = route(
  {
    roles: ['admin'],
  },
  async ({ supabase, membership }) => {
    if (!membership) throw new AppError('FORBIDDEN', 'Admin membership required');

    const { data, error } = await supabase
      .from('memberships')
      .select('id, org_id, user_id, role, created_at, profiles ( email, full_name )')
      .eq('org_id', membership.orgId)
      .order('created_at', { ascending: true })
      .returns<MemberRow[]>();

    if (error) {
      throw new AppError('INTERNAL_ERROR', 'Failed to load members');
    }

    return data ?? [];
  },
);

export const POST = route(
  {
    roles: ['admin'],
    bodySchema: inviteMemberSchema,
  },
  async ({ supabase, user, membership, body }) => {
    if (!user || !membership) throw new AppError('FORBIDDEN', 'Admin membership required');

    const admin = createAdminClient();

    // Check if profile already exists for this email
    const { data: existingProfile } = await admin
      .from('profiles')
      .select('id')
      .eq('email', body.email.toLowerCase())
      .maybeSingle<{ id: string }>();

    let targetUserId = existingProfile?.id;
    if (!targetUserId) {
      const { data: invited, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(
        body.email,
      );
      if (inviteErr || !invited.user) {
        throw new AppError('BAD_REQUEST', inviteErr?.message ?? 'Failed to invite user');
      }
      targetUserId = invited.user.id;
    }

    const { data: created, error: insertErr } = await supabase
      .from('memberships')
      .insert({
        org_id: membership.orgId,
        user_id: targetUserId,
        role: body.role,
      })
      .select('id, org_id, user_id, role, created_at')
      .single();

    if (insertErr || !created) {
      throw new AppError('CONFLICT', insertErr?.message ?? 'User is already a member');
    }

    await writeAuditLog({
      orgId: membership.orgId,
      actorId: user.id,
      action: 'member.invite',
      targetType: 'membership',
      targetId: created.id,
      metadata: { email: body.email, role: body.role },
    });

    return created;
  },
);

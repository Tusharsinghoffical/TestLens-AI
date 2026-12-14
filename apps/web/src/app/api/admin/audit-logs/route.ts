import { AppError } from '@testlens/shared';
import { route } from '@/lib/api/handler';

export const GET = route(
  {
    roles: ['admin'],
  },
  async ({ supabase, membership }) => {
    if (!membership) throw new AppError('FORBIDDEN', 'Admin membership required');

    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .eq('org_id', membership.orgId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      throw new AppError('INTERNAL_ERROR', 'Failed to load audit logs');
    }

    return data ?? [];
  },
);

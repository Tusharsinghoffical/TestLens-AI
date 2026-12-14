import type { OrgRole } from '@testlens/shared';
import { createClient } from '@/lib/supabase/server';

export interface AuthUserSummary {
  id: string;
  email: string | null;
  fullName: string | null;
}

export interface AuthOrgSummary {
  id: string;
  name: string;
  slug: string | null;
}

export interface UserOrgContext {
  user: AuthUserSummary;
  org: AuthOrgSummary | null;
  role: OrgRole | null;
}

interface MembershipQueryRow {
  role: OrgRole;
  organizations: {
    id: string;
    name: string;
    slug: string | null;
  } | null;
}

export async function getCurrentUserOrgContext(): Promise<UserOrgContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const { data: memberships } = await supabase
    .from('memberships')
    .select('role, organizations ( id, name, slug )')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })
    .limit(1)
    .returns<MembershipQueryRow[]>();

  const first = memberships?.[0];
  const fullName =
    typeof user.user_metadata?.['full_name'] === 'string' ? user.user_metadata['full_name'] : null;

  return {
    user: {
      id: user.id,
      email: user.email ?? null,
      fullName,
    },
    org: first?.organizations ?? null,
    role: first?.role ?? null,
  };
}

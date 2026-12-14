import type { SupabaseClient } from '@supabase/supabase-js';
import type { NextRequest } from 'next/server';
import { AppError, type OrgRole } from '@testlens/shared';

export interface ActiveMembership {
  orgId: string;
  role: OrgRole;
}

export async function getActiveMembership(
  supabase: SupabaseClient,
  userId: string,
  orgId?: string,
): Promise<ActiveMembership> {
  let query = supabase
    .from('memberships')
    .select('org_id, role')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1);

  if (orgId) {
    query = query.eq('org_id', orgId);
  }

  const { data, error } = await query.returns<Array<{ org_id: string; role: OrgRole }>>();

  if (error || !data || data.length === 0 || !data[0]) {
    throw new AppError('FORBIDDEN', 'Organization membership required');
  }

  return {
    orgId: data[0].org_id,
    role: data[0].role,
  };
}

export async function requireRole(
  supabase: SupabaseClient,
  userId: string,
  allowedRoles: readonly OrgRole[],
  orgId?: string,
): Promise<ActiveMembership> {
  const membership = await getActiveMembership(supabase, userId, orgId);
  if (!allowedRoles.includes(membership.role)) {
    throw new AppError('FORBIDDEN', 'Insufficient permissions for this action');
  }
  return membership;
}

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export function assertSameOrigin(request: NextRequest): void {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return;
  }

  const requestOrigin = new URL(request.url).origin;
  const appUrl = process.env['NEXT_PUBLIC_APP_URL'];
  const allowedOrigins = new Set<string>([requestOrigin]);
  if (appUrl) {
    try {
      allowedOrigins.add(new URL(appUrl).origin);
    } catch {
      // Ignore malformed NEXT_PUBLIC_APP_URL
    }
  }

  const originHeader = request.headers.get('origin');
  if (originHeader) {
    if (!allowedOrigins.has(originHeader)) {
      throw new AppError('FORBIDDEN', 'Cross-origin request rejected');
    }
    return;
  }

  const refererHeader = request.headers.get('referer');
  if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (!allowedOrigins.has(refererOrigin)) {
        throw new AppError('FORBIDDEN', 'Cross-origin referer rejected');
      }
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      throw new AppError('FORBIDDEN', 'Invalid referer header');
    }
  }
}

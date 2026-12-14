import { z } from 'zod';
import {
  AppError,
  createSessionSchema,
  detectMeetingPlatform,
  listQuerySchema,
} from '@testlens/shared';
import { route } from '@/lib/api/handler';

const sessionsListQuerySchema = listQuerySchema.extend({
  cursor: z.string().datetime().optional(),
});

export const POST = route(
  {
    bodySchema: createSessionSchema,
  },
  async ({ supabase, user, membership, body }) => {
    if (!user || !membership) {
      throw new AppError('FORBIDDEN', 'Organization membership required');
    }

    const orgId = body.orgId ?? membership.orgId;
    const platform = detectMeetingPlatform(body.meetingUrl);

    const { data: org } = await supabase
      .from('organizations')
      .select('retention_days, analysis_mode')
      .eq('id', orgId)
      .maybeSingle<{ retention_days?: number; analysis_mode?: 'quick' | 'standard' | 'deep' }>();

    const retentionDays = org?.retention_days ?? 30;
    const deleteAfter = new Date(Date.now() + retentionDays * 86_400_000).toISOString();
    const analysisMode = body.analysisMode ?? org?.analysis_mode ?? 'standard';

    const { data, error } = await supabase
      .from('sessions')
      .insert({
        org_id: orgId,
        project_id: body.projectId ?? null,
        user_id: user.id,
        title: body.title,
        meeting_url: body.meetingUrl,
        platform,
        analysis_mode: analysisMode,
        delete_after: deleteAfter,
        consent_confirmed: body.consentConfirmed,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError('FORBIDDEN', error?.message ?? 'Failed to create session');
    }

    return data;
  },
);

export const GET = route(
  {
    querySchema: sessionsListQuerySchema,
  },
  async ({ supabase, query }) => {
    const limit = query.pageSize;

    let dbQuery = supabase
      .from('sessions')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .limit(limit + 1);

    if (query.cursor) {
      dbQuery = dbQuery.lt('created_at', query.cursor);
    } else if (query.page > 1) {
      const from = (query.page - 1) * limit;
      dbQuery = dbQuery.range(from, from + limit);
    }

    if (query.status) {
      dbQuery = dbQuery.eq('status', query.status);
    }

    if (query.q) {
      dbQuery = dbQuery.ilike('title', `%${query.q}%`);
    }

    const { data, count, error } = await dbQuery;
    if (error) {
      throw new AppError('INTERNAL_ERROR', 'Failed to list sessions');
    }

    const rows = (data ?? []) as Array<{ created_at: string }>;
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? (items[items.length - 1]?.created_at ?? null) : null;

    return {
      items,
      page: query.page,
      pageSize: query.pageSize,
      nextCursor,
      total: count ?? items.length,
    };
  },
);

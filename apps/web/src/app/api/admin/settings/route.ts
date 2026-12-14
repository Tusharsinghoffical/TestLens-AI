import { z } from 'zod';
import { analysisModeSchema, AppError } from '@testlens/shared';
import { writeAuditLog } from '@/lib/api/audit';
import { route } from '@/lib/api/handler';

const updateSettingsSchema = z
  .object({
    retentionDays: z.number().int().min(1).max(3650).optional(),
    monthlyAiBudgetUsd: z.number().min(0).max(100_000).optional(),
    analysisMode: analysisModeSchema.optional(),
    maxConcurrentJobs: z.number().int().min(1).max(20).optional(),
    storageQuotaMb: z.number().int().min(100).max(1_000_000).optional(),
    deleteMediaAfterReport: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'At least one setting must be provided');

export const GET = route(
  {
    roles: ['admin'],
  },
  async ({ supabase, membership }) => {
    if (!membership) throw new AppError('FORBIDDEN', 'Admin membership required');

    const [{ data, error }, { data: storageUsedBytes }] = await Promise.all([
      supabase
        .from('organizations')
        .select(
          'id, name, retention_days, monthly_ai_budget_usd, analysis_mode, max_concurrent_jobs, storage_quota_mb, delete_media_after_report',
        )
        .eq('id', membership.orgId)
        .single(),
      supabase.rpc('get_org_storage_bytes', { p_org_id: membership.orgId }),
    ]);

    if (error || !data) {
      throw new AppError('NOT_FOUND', 'Organization not found');
    }

    return {
      ...data,
      storageUsedBytes: typeof storageUsedBytes === 'number' ? storageUsedBytes : 0,
    };
  },
);

export const PATCH = route(
  {
    roles: ['admin'],
    bodySchema: updateSettingsSchema,
  },
  async ({ supabase, user, membership, body }) => {
    if (!user || !membership) throw new AppError('FORBIDDEN', 'Admin membership required');

    const updates: Record<string, unknown> = {};
    if (body.retentionDays !== undefined) updates['retention_days'] = body.retentionDays;
    if (body.monthlyAiBudgetUsd !== undefined)
      updates['monthly_ai_budget_usd'] = body.monthlyAiBudgetUsd;
    if (body.analysisMode !== undefined) updates['analysis_mode'] = body.analysisMode;
    if (body.maxConcurrentJobs !== undefined)
      updates['max_concurrent_jobs'] = body.maxConcurrentJobs;
    if (body.storageQuotaMb !== undefined) updates['storage_quota_mb'] = body.storageQuotaMb;
    if (body.deleteMediaAfterReport !== undefined)
      updates['delete_media_after_report'] = body.deleteMediaAfterReport;

    const { data, error } = await supabase
      .from('organizations')
      .update(updates)
      .eq('id', membership.orgId)
      .select(
        'id, name, retention_days, monthly_ai_budget_usd, analysis_mode, max_concurrent_jobs, storage_quota_mb, delete_media_after_report',
      )
      .single();

    if (error || !data) {
      throw new AppError('FORBIDDEN', error?.message ?? 'Failed to update settings');
    }

    await writeAuditLog({
      orgId: membership.orgId,
      actorId: user.id,
      action: 'org.settings_update',
      targetType: 'organization',
      targetId: membership.orgId,
      metadata: updates,
    });

    return data;
  },
);

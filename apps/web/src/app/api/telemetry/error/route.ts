import { z } from 'zod';
import { AppError } from '@testlens/shared';
import { route } from '@/lib/api/handler';
import { createAdminClient } from '@/lib/supabase/admin';

const telemetryErrorSchema = z.object({
  source: z.enum(['web', 'edge', 'desktop', 'extension']).default('desktop'),
  message: z.string().trim().min(1).max(1000),
  stack: z.string().max(4000).optional(),
  sessionId: z.string().uuid().optional(),
  appVersion: z.string().max(64).optional(),
  os: z.string().max(64).optional(),
});

export const POST = route(
  {
    auth: false,
    rateLimit: {
      keyPrefix: 'telemetry_error',
      max: 5,
      windowSec: 60,
    },
    bodySchema: telemetryErrorSchema,
    skipOriginCheck: true,
  },
  async ({ body }) => {
    const admin = createAdminClient();
    const { error } = await admin.from('error_events').insert({
      source: body.source,
      message: body.message,
      stack: body.stack ?? null,
      session_id: body.sessionId ?? null,
      metadata: {
        ...(body.appVersion ? { appVersion: body.appVersion } : {}),
        ...(body.os ? { os: body.os } : {}),
      },
    });

    if (error) {
      throw new AppError('INTERNAL_ERROR', 'Failed to record telemetry event');
    }

    return { recorded: true };
  },
);

import { z } from 'zod';
import { AppError } from '@testlens/shared';
import { route } from '@/lib/api/handler';

const uuidSchema = z.string().uuid('Invalid session id');

export const POST = route(
  {
    rateLimit: {
      keyPrefix: 'session_analyze',
      max: 10,
      windowSec: 3600,
    },
  },
  async ({ supabase, params }) => {
    const sessionId = uuidSchema.parse(params['id']);

    const { data: session, error: sessErr } = await supabase
      .from('sessions')
      .select('id')
      .eq('id', sessionId)
      .single();

    if (sessErr || !session) {
      throw new AppError('NOT_FOUND', 'Session not found');
    }

    const { data, error } = await supabase.functions.invoke('start-analysis', {
      body: { sessionId },
    });

    if (error) {
      throw new AppError('INTERNAL_ERROR', 'Failed to start analysis');
    }

    return data ?? { started: true, sessionId };
  },
);

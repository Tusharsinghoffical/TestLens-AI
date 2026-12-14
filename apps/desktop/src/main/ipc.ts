import { z } from 'zod';
import {
  createSessionSchema,
  ipcCommandSchema,
  ipcScreenshotSchema,
  ipcStartSessionSchema,
  ipcUploadProgressSchema,
} from '@testlens/shared';

export const desktopStartRequestSchema = z.union([
  ipcStartSessionSchema,
  createSessionSchema.extend({
    sourceId: z.string().min(1).max(256),
  }),
]);

export type DeepLinkAction =
  { type: 'auth_callback'; code: string } | { type: 'start_session'; sessionId: string } | null;

export function parseDeepLinkUrl(rawUrl: string): DeepLinkAction {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'testlens:') {
      return null;
    }

    if (parsed.hostname === 'auth' && parsed.pathname === '/callback') {
      const code = parsed.searchParams.get('code');
      return code ? { type: 'auth_callback', code } : null;
    }

    if (parsed.hostname === 'start') {
      const sessionId = parsed.searchParams.get('session');
      if (sessionId && /^[0-9a-f-]{36}$/i.test(sessionId)) {
        return { type: 'start_session', sessionId };
      }
    }

    return null;
  } catch {
    return null;
  }
}

export function validateIpcPayload<T>(schema: z.ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new Error(`Invalid IPC payload: ${result.error.message}`);
  }
  return result.data;
}

export { ipcCommandSchema, ipcScreenshotSchema, ipcStartSessionSchema, ipcUploadProgressSchema };

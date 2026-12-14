import { z } from 'zod';
import type { Platform } from './types';

// ---------------------------------------------------------------------------
// Analysis & Domain Enums
// ---------------------------------------------------------------------------

export const orgRoleSchema = z.enum(['admin', 'tester']);

export const sessionStatusSchema = z.enum([
  'created',
  'recording',
  'uploading',
  'processing',
  'completed',
  'failed',
]);

export const assetKindSchema = z.enum([
  'recording',
  'analysis_video',
  'audio_chunk',
  'keyframe',
  'screenshot',
  'report_pdf',
  'console',
]);

export const severitySchema = z.enum(['critical', 'high', 'medium', 'low', 'info']);

export const stepStatusSchema = z.enum(['pending', 'running', 'done', 'failed']);

export const platformSchema = z.enum(['google_meet', 'zoom', 'teams', 'other']);

export const issueStatusSchema = z.enum(['open', 'confirmed', 'dismissed', 'fixed']);

export const findingSourceSchema = z.enum(['frame', 'screenshot', 'transcript', 'correlation']);

export const stepNameSchema = z.enum([
  'transcribe',
  'frames',
  'shots',
  'correlate',
  'dedupe',
  'report',
  'finalize',
]);

export const analysisModeSchema = z.enum(['quick', 'standard', 'deep']);

// ---------------------------------------------------------------------------
// Meeting URL allow-list (Google Meet, Zoom, Microsoft Teams only)
// ---------------------------------------------------------------------------

export const MEETING_URL_REGEX =
  /^https:\/\/(?:meet\.google\.com\/[a-z0-9-]+(?:[/?#][^\s]*)?|(?:[a-z0-9-]+\.)?zoom\.us\/(?:j|wc|my|s)\/[^\s]+|teams\.(?:microsoft|live)\.com\/[^\s]+)$/i;

export const meetingUrlSchema = z
  .string()
  .trim()
  .max(2048, 'Meeting URL is too long')
  .regex(MEETING_URL_REGEX, 'Only Google Meet, Zoom, or Microsoft Teams HTTPS URLs are allowed');

export function detectMeetingPlatform(url: string): Platform {
  const normalized = url.trim().toLowerCase();
  if (normalized.startsWith('https://meet.google.com/')) {
    return 'google_meet';
  }
  if (/^https:\/\/(?:[a-z0-9-]+\.)?zoom\.us\//.test(normalized)) {
    return 'zoom';
  }
  if (/^https:\/\/teams\.(?:microsoft|live)\.com\//.test(normalized)) {
    return 'teams';
  }
  return 'other';
}

// ---------------------------------------------------------------------------
// API Request Schemas
// ---------------------------------------------------------------------------

export const createSessionSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200, 'Title is too long'),
  meetingUrl: meetingUrlSchema,
  projectId: z.string().uuid().optional(),
  orgId: z.string().uuid().optional(),
  analysisMode: analysisModeSchema.optional(),
  consentConfirmed: z.literal(true, {
    errorMap: () => ({ message: 'Recording consent must be confirmed' }),
  }),
});

export const registerAssetSchema = z.object({
  kind: assetKindSchema,
  storagePath: z.string().trim().min(1, 'storagePath is required').max(512),
  mimeType: z.string().trim().max(128).optional(),
  sizeBytes: z.number().int().min(0).optional(),
  offsetMs: z.number().int().min(0).default(0),
  durationMs: z.number().int().min(0).optional(),
  label: z.string().trim().max(240).optional(),
  metadata: z.record(z.unknown()).default({}),
});

export const issueUpdateSchema = z.object({
  status: issueStatusSchema,
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  status: sessionStatusSchema.optional(),
  q: z.string().trim().max(200).optional(),
});

// ---------------------------------------------------------------------------
// Desktop IPC Payload Schemas
// ---------------------------------------------------------------------------

export const ipcStartSessionSchema = z.object({
  sessionId: z.string().uuid(),
  meetingUrl: meetingUrlSchema,
  sourceId: z.string().min(1).max(256),
  title: z.string().trim().min(1).max(200),
});

export const ipcCommandSchema = z.object({
  sessionId: z.string().uuid(),
  command: z.enum(['pause', 'resume', 'mute', 'unmute', 'stop', 'mark_bug']),
});

export const ipcScreenshotSchema = z.object({
  sessionId: z.string().uuid(),
  offsetMs: z.number().int().min(0),
  mode: z.enum(['full', 'region', 'focus']),
  region: z
    .object({
      x: z.number().int().min(0),
      y: z.number().int().min(0),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    })
    .optional(),
  label: z.string().trim().max(240).optional(),
});

export const ipcUploadProgressSchema = z.object({
  sessionId: z.string().uuid(),
  fileName: z.string().min(1).max(255),
  bytesUploaded: z.number().int().min(0),
  bytesTotal: z.number().int().positive(),
  totalProgressPct: z.number().min(0).max(100),
});

export type CreateSessionInput = z.infer<typeof createSessionSchema>;
export type RegisterAssetInput = z.infer<typeof registerAssetSchema>;
export type IssueUpdateInput = z.infer<typeof issueUpdateSchema>;
export type ListQueryInput = z.infer<typeof listQuerySchema>;
export type IpcStartSessionPayload = z.infer<typeof ipcStartSessionSchema>;
export type IpcCommandPayload = z.infer<typeof ipcCommandSchema>;
export type IpcScreenshotPayload = z.infer<typeof ipcScreenshotSchema>;
export type IpcUploadProgressPayload = z.infer<typeof ipcUploadProgressSchema>;

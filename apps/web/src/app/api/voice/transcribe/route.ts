import { NextResponse, type NextRequest } from 'next/server';
import { run } from '@testlens/ai-gateway';
import { AppError } from '@testlens/shared';
import { checkRateLimit } from '@/lib/api/rate-limit';
import { assertSameOrigin } from '@/lib/api/require-role';
import { createClient } from '@/lib/supabase/server';

const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // 2 MB

export async function POST(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();
  try {
    assertSameOrigin(req);

    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      throw new AppError('UNAUTHORIZED', 'Authentication required');
    }

    const allowed = await checkRateLimit(`voice_transcribe:${user.id}`, 20, 60);
    if (!allowed) {
      throw new AppError('RATE_LIMITED', 'Too many voice transcription requests');
    }

    const form = await req.formData();
    const file = form.get('audio');
    if (!(file instanceof Blob)) {
      throw new AppError('VALIDATION_ERROR', 'audio file is required');
    }
    if (file.size > MAX_AUDIO_BYTES) {
      throw new AppError('PAYLOAD_TOO_LARGE', 'Push-to-talk audio exceeds 2MB limit');
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await run({
      task: 'transcribe',
      prompt:
        'Voice commands: lens screenshot, lens capture area, lens mark bug, lens pause, lens resume, lens mute, lens unmute, lens stop session, confirm',
      audio: {
        bytes,
        filename: 'ptt.webm',
        mimeType: file.type || 'audio/webm',
      },
    });

    const parsed = JSON.parse(result.text) as { text?: string };
    return NextResponse.json(
      { ok: true, data: { text: parsed.text ?? '' } },
      { headers: { 'x-request-id': requestId } },
    );
  } catch (err) {
    const appErr =
      err instanceof AppError ? err : new AppError('INTERNAL_ERROR', 'Voice transcription failed');
    return NextResponse.json(
      { ok: false, error: appErr.toJSON() },
      { status: appErr.status, headers: { 'x-request-id': requestId } },
    );
  }
}

import { describe, expect, it } from 'vitest';
import {
  createSessionSchema,
  detectMeetingPlatform,
  ipcCommandSchema,
  ipcScreenshotSchema,
  ipcStartSessionSchema,
  ipcUploadProgressSchema,
  listQuerySchema,
  meetingUrlSchema,
} from './schemas';

describe('meetingUrlSchema', () => {
  it('accepts valid Google Meet, Zoom, and Microsoft Teams HTTPS URLs', () => {
    const validUrls = [
      'https://meet.google.com/abc-defg-hij',
      'https://meet.google.com/abc-defg-hij?authuser=0',
      'https://zoom.us/j/12345678901',
      'https://us02web.zoom.us/j/987654321?pwd=xyz',
      'https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc',
      'https://teams.live.com/meet/9384729384',
    ];

    for (const url of validUrls) {
      expect(meetingUrlSchema.safeParse(url).success).toBe(true);
    }
  });

  it('rejects non-HTTPS, spoofing domains, and unsupported providers', () => {
    const invalidUrls = [
      'http://meet.google.com/abc-defg-hij',
      'javascript:alert(1)',
      'https://meet.google.com.evil.com/abc-defg-hij',
      'https://zoom.us.attacker.com/j/12345',
      'https://evil.com/meet.google.com/abc',
      'https://discord.com/channels/123/456',
      'not-a-url',
      '',
    ];

    for (const url of invalidUrls) {
      expect(meetingUrlSchema.safeParse(url).success).toBe(false);
    }
  });

  it('detects meeting platform correctly', () => {
    expect(detectMeetingPlatform('https://meet.google.com/abc-defg-hij')).toBe('google_meet');
    expect(detectMeetingPlatform('https://us02web.zoom.us/j/123')).toBe('zoom');
    expect(detectMeetingPlatform('https://teams.microsoft.com/l/meetup-join/1')).toBe('teams');
    expect(detectMeetingPlatform('https://example.com')).toBe('other');
  });
});

describe('createSessionSchema', () => {
  const validPayload = {
    title: 'Checkout flow regression',
    meetingUrl: 'https://meet.google.com/abc-defg-hij',
    consentConfirmed: true as const,
  };

  it('accepts valid session with literal consentConfirmed=true', () => {
    const res = createSessionSchema.safeParse(validPayload);
    expect(res.success).toBe(true);
  });

  it('rejects consentConfirmed=false or missing', () => {
    expect(
      createSessionSchema.safeParse({ ...validPayload, consentConfirmed: false }).success,
    ).toBe(false);
    const withoutConsent = {
      title: validPayload.title,
      meetingUrl: validPayload.meetingUrl,
    };
    expect(createSessionSchema.safeParse(withoutConsent).success).toBe(false);
  });
});

describe('listQuerySchema', () => {
  it('applies defaults and coerces valid bounds', () => {
    const parsed = listQuerySchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(20);

    const coerced = listQuerySchema.parse({ page: '3', pageSize: '50', status: 'completed' });
    expect(coerced.page).toBe(3);
    expect(coerced.pageSize).toBe(50);
    expect(coerced.status).toBe('completed');
  });

  it('rejects out-of-bounds page and pageSize', () => {
    expect(listQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(listQuerySchema.safeParse({ page: -1 }).success).toBe(false);
    expect(listQuerySchema.safeParse({ pageSize: 0 }).success).toBe(false);
    expect(listQuerySchema.safeParse({ pageSize: 51 }).success).toBe(false);
  });
});

describe('desktop IPC payload schemas', () => {
  const sessionId = '11111111-1111-4111-8111-111111111111';

  it('validates startSession, command, screenshot, and uploadProgress', () => {
    expect(
      ipcStartSessionSchema.safeParse({
        sessionId,
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        sourceId: 'screen:0:0',
        title: 'Bug hunt',
      }).success,
    ).toBe(true);

    expect(ipcCommandSchema.safeParse({ sessionId, command: 'mark_bug' }).success).toBe(true);
    expect(ipcCommandSchema.safeParse({ sessionId, command: 'invalid' }).success).toBe(false);

    expect(
      ipcScreenshotSchema.safeParse({
        sessionId,
        offsetMs: 1200,
        mode: 'region',
        region: { x: 10, y: 20, width: 400, height: 300 },
      }).success,
    ).toBe(true);

    expect(
      ipcUploadProgressSchema.safeParse({
        sessionId,
        fileName: 'recording.webm',
        bytesUploaded: 1024,
        bytesTotal: 2048,
        totalProgressPct: 50,
      }).success,
    ).toBe(true);
  });
});

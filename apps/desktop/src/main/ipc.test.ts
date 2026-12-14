import { describe, expect, it } from 'vitest';
import { ipcCommandSchema, parseDeepLinkUrl, validateIpcPayload } from './ipc';

describe('parseDeepLinkUrl', () => {
  it('parses testlens://auth/callback?code=...', () => {
    expect(parseDeepLinkUrl('testlens://auth/callback?code=abc123')).toEqual({
      type: 'auth_callback',
      code: 'abc123',
    });
  });

  it('parses testlens://start?session=<uuid>', () => {
    const uuid = '11111111-1111-4111-8111-111111111111';
    expect(parseDeepLinkUrl(`testlens://start?session=${uuid}`)).toEqual({
      type: 'start_session',
      sessionId: uuid,
    });
  });

  it('ignores non-testlens or malformed URLs', () => {
    expect(parseDeepLinkUrl('https://evil.com/auth/callback?code=x')).toBeNull();
    expect(parseDeepLinkUrl('testlens://start?session=not-a-uuid')).toBeNull();
  });
});

describe('validateIpcPayload', () => {
  it('accepts valid IPC payloads and rejects illegal ones', () => {
    const valid = validateIpcPayload(ipcCommandSchema, {
      sessionId: '11111111-1111-4111-8111-111111111111',
      command: 'pause',
    });
    expect(valid.command).toBe('pause');

    expect(() =>
      validateIpcPayload(ipcCommandSchema, {
        sessionId: 'bad-id',
        command: 'drop_database',
      }),
    ).toThrow('Invalid IPC payload');
  });
});

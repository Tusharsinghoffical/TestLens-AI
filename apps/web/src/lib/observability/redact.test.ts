import { describe, expect, it } from 'vitest';
import { redactPayload, redactString } from './redact';

describe('redactString & redactPayload', () => {
  it('strips Bearer tokens, API keys, and URL query strings', () => {
    const raw =
      'Failed calling https://meet.google.com/abc-defg-hij?authuser=1&token=secret123 with Bearer eyJhbGciOiJIUzI1NiJ9.abc.def';
    const clean = redactString(raw);

    expect(clean).not.toContain('authuser=1');
    expect(clean).not.toContain('secret123');
    expect(clean).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(clean).toContain('?[REDACTED]');
    expect(clean).toContain('Bearer [REDACTED]');
  });

  it('redacts sensitive object keys recursively', () => {
    const payload = {
      message: 'Error at https://zoom.us/j/123?pwd=xyz',
      headers: {
        authorization: 'Bearer secret-token',
        'x-custom': 'ok',
      },
      nested: {
        apiKey: 'AIzaSy123',
        apikey: 'sb_secret_123',
        refresh_token: 'rt_123',
      },
    };

    const redacted = redactPayload(payload) as typeof payload;
    expect(redacted.message).toBe('Error at https://zoom.us/j/123?[REDACTED]');
    expect(redacted.headers.authorization).toBe('[REDACTED]');
    expect(redacted.headers['x-custom']).toBe('ok');
    expect(redacted.nested.apikey).toBe('[REDACTED]');
    expect(redacted.nested.refresh_token).toBe('[REDACTED]');
  });
});

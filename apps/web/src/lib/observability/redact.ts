const SECRET_KEY_RE =
  /^(authorization|cookie|token|access_token|refresh_token|secret|password|apikey|api_key)$/i;

export function redactString(value: string): string {
  // Strip Bearer tokens
  let out = value.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  // Strip query strings from URLs
  out = out.replace(/(https?:\/\/[^\s?#]+)\?[^\s#]*/gi, '$1?[REDACTED]');
  // Strip key=secret style pairs
  out = out.replace(/\b(token|secret|password|apikey|api_key|key)=([^&\s]+)/gi, '$1=[REDACTED]');
  return out;
}

export function redactPayload(input: unknown): unknown {
  if (typeof input === 'string') {
    return redactString(input);
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactPayload(item));
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      if (SECRET_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactPayload(v);
      }
    }
    return out;
  }
  return input;
}

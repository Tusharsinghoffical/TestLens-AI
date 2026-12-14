export function sanitizeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next) {
    return fallback;
  }

  const trimmed = next.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }

  // Disallow control characters or embedded protocol schemes.
  if (/[\r\n]/.test(trimmed) || /^\/[^/]*:/.test(trimmed)) {
    return fallback;
  }

  return trimmed;
}

export function buildDesktopCallbackUrl(code: string): string {
  const params = new URLSearchParams({ code });
  return `testlens://auth/callback?${params.toString()}`;
}

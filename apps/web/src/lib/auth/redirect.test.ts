import { describe, expect, it } from 'vitest';
import { buildDesktopCallbackUrl, sanitizeNextPath } from './redirect';

describe('sanitizeNextPath', () => {
  it('allows safe relative paths', () => {
    expect(sanitizeNextPath('/dashboard')).toBe('/dashboard');
    expect(sanitizeNextPath('/sessions/123?tab=issues')).toBe('/sessions/123?tab=issues');
  });

  it('blocks open redirects and falls back to /dashboard', () => {
    expect(sanitizeNextPath(null)).toBe('/dashboard');
    expect(sanitizeNextPath('')).toBe('/dashboard');
    expect(sanitizeNextPath('https://evil.com')).toBe('/dashboard');
    expect(sanitizeNextPath('//evil.com')).toBe('/dashboard');
    expect(sanitizeNextPath('/\\evil.com')).toBe('/dashboard');
    expect(sanitizeNextPath('/javascript:alert(1)')).toBe('/dashboard');
    expect(sanitizeNextPath('/dashboard\r\nLocation: https://evil.com')).toBe('/dashboard');
  });
});

describe('buildDesktopCallbackUrl', () => {
  it('constructs testlens://auth/callback with encoded code', () => {
    expect(buildDesktopCallbackUrl('abc+123/xyz')).toBe(
      'testlens://auth/callback?code=abc%2B123%2Fxyz',
    );
  });
});

import { describe, expect, it } from 'vitest';
import { EXTENSION_NAME, NATIVE_HOST_NAME, sanitizeConsolePathname } from './background';

describe('extension background', () => {
  it('exports extension constants', () => {
    expect(EXTENSION_NAME).toBe('TestLens AI');
    expect(NATIVE_HOST_NAME).toBe('com.testlens.desktop');
  });

  it('sanitizeConsolePathname strips origin and query strings', () => {
    expect(
      sanitizeConsolePathname('https://meet.google.com/abc-defg-hij?authuser=0&token=secret'),
    ).toBe('/abc-defg-hij');
    expect(sanitizeConsolePathname('/api/sessions?secret=123')).toBe('/api/sessions');
  });
});

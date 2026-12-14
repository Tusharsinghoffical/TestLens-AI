import { describe, expect, it } from 'vitest';
import { AppError } from './errors';
import { formatMs, parseHmsToMs } from './format';

describe('formatMs', () => {
  it('formats milliseconds to HH:MM:SS', () => {
    expect(formatMs(0)).toBe('00:00:00');
    expect(formatMs(5_000)).toBe('00:00:05');
    expect(formatMs(65_000)).toBe('00:01:05');
    expect(formatMs(3_661_999)).toBe('01:01:01');
    expect(formatMs(360_000_000)).toBe('100:00:00');
  });

  it('clamps negative and non-finite inputs to 00:00:00', () => {
    expect(formatMs(-500)).toBe('00:00:00');
    expect(formatMs(Number.NaN)).toBe('00:00:00');
    expect(formatMs(Number.POSITIVE_INFINITY)).toBe('00:00:00');
  });
});

describe('parseHmsToMs', () => {
  it('parses HH:MM:SS and MM:SS strings', () => {
    expect(parseHmsToMs('00:00:05')).toBe(5_000);
    expect(parseHmsToMs('01:01:01')).toBe(3_661_000);
    expect(parseHmsToMs('02:30')).toBe(150_000);
  });

  it('throws AppError on invalid timestamp', () => {
    expect(() => parseHmsToMs('invalid')).toThrow(AppError);
    expect(() => parseHmsToMs('00:99:00')).toThrow(AppError);
  });
});

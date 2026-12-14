import { describe, expect, it } from 'vitest';
import { shouldTriggerHotkey, snapToWorkAreaEdge } from './floating';

describe('snapToWorkAreaEdge', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };

  it('snaps to left/top and right/bottom edges within threshold', () => {
    expect(snapToWorkAreaEdge({ x: 10, y: 12, width: 280, height: 88 }, workArea)).toEqual({
      x: 0,
      y: 0,
    });

    expect(snapToWorkAreaEdge({ x: 1630, y: 945, width: 280, height: 88 }, workArea)).toEqual({
      x: 1640,
      y: 952,
    });
  });

  it('clamps out-of-bounds coordinates inside workArea', () => {
    expect(snapToWorkAreaEdge({ x: -50, y: 2000, width: 280, height: 88 }, workArea)).toEqual({
      x: 0,
      y: 952,
    });
  });
});

describe('shouldTriggerHotkey', () => {
  it('enforces 400ms cooldown between triggers', () => {
    expect(shouldTriggerHotkey(1000, 1200, 400)).toBe(false);
    expect(shouldTriggerHotkey(1000, 1399, 400)).toBe(false);
    expect(shouldTriggerHotkey(1000, 1400, 400)).toBe(true);
  });
});

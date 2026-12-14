import { describe, expect, it } from 'vitest';
import {
  applyPixelBlurRegions,
  globalPointToDisplayLocalRect,
  toPhysicalCropRect,
  type DisplayMetrics,
  type LogicalRect,
} from './screenshot-math';

describe('toPhysicalCropRect (table-driven)', () => {
  const cases: Array<{
    name: string;
    selection: LogicalRect;
    display: DisplayMetrics;
    expected: LogicalRect;
  }> = [
    {
      name: '1x scale primary display',
      selection: { x: 100, y: 200, width: 400, height: 300 },
      display: { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
      expected: { x: 100, y: 200, width: 400, height: 300 },
    },
    {
      name: '2x Retina HiDPI display',
      selection: { x: 100, y: 200, width: 400, height: 300 },
      display: { bounds: { x: 0, y: 0, width: 1440, height: 900 }, scaleFactor: 2 },
      expected: { x: 200, y: 400, width: 800, height: 600 },
    },
    {
      name: '1.5x Windows scaling on secondary display',
      selection: { x: 10, y: 20, width: 200, height: 100 },
      display: { bounds: { x: 1920, y: 0, width: 1280, height: 720 }, scaleFactor: 1.5 },
      expected: { x: 15, y: 30, width: 300, height: 150 },
    },
    {
      name: 'clamps selection exceeding display bounds',
      selection: { x: -20, y: 800, width: 2000, height: 500 },
      display: { bounds: { x: 0, y: 0, width: 1000, height: 900 }, scaleFactor: 2 },
      expected: { x: 0, y: 1600, width: 2000, height: 200 },
    },
  ];

  it.each(cases)('$name', ({ selection, display, expected }) => {
    expect(toPhysicalCropRect(selection, display)).toEqual(expected);
  });
});

describe('globalPointToDisplayLocalRect (mouse focus 400x300)', () => {
  const cases: Array<{
    name: string;
    cursor: { x: number; y: number };
    display: DisplayMetrics;
    expected: LogicalRect;
  }> = [
    {
      name: 'centered on primary display',
      cursor: { x: 500, y: 500 },
      display: { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
      expected: { x: 300, y: 350, width: 400, height: 300 },
    },
    {
      name: 'negative-x secondary monitor to the left',
      cursor: { x: -500, y: 300 },
      display: { bounds: { x: -1920, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
      expected: { x: 1220, y: 150, width: 400, height: 300 },
    },
    {
      name: 'clamped near top-left corner',
      cursor: { x: 20, y: 10 },
      display: { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
      expected: { x: 0, y: 0, width: 400, height: 300 },
    },
  ];

  it.each(cases)('$name', ({ cursor, display, expected }) => {
    expect(globalPointToDisplayLocalRect(cursor, { width: 400, height: 300 }, display)).toEqual(
      expected,
    );
  });
});

describe('applyPixelBlurRegions', () => {
  it('blurs pixels inside the target region while preserving outside pixels', () => {
    // 4x4 RGBA image
    const buf = new Uint8Array(4 * 4 * 4);
    buf[0] = 255; // (0,0) red
    buf[3] = 255;
    buf[4] = 0; // (1,0)
    buf[7] = 255;
    // (3,3) untouched pixel
    const cornerIdx = (3 * 4 + 3) * 4;
    buf[cornerIdx] = 42;
    buf[cornerIdx + 3] = 255;

    const blurred = applyPixelBlurRegions(buf, 4, 4, [{ x: 0, y: 0, width: 2, height: 2 }], 2);
    expect(blurred[0]).toBe(64); // average of [255, 0, 0, 0]
    expect(blurred[cornerIdx]).toBe(42);
  });
});

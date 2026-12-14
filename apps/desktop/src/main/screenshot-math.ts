export interface LogicalRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DisplayMetrics {
  bounds: LogicalRect;
  scaleFactor: number;
}

export function toPhysicalCropRect(
  selectionInDisplayLogical: LogicalRect,
  display: DisplayMetrics,
): LogicalRect {
  const scale = display.scaleFactor > 0 ? display.scaleFactor : 1;

  const clampedX = Math.max(0, Math.min(display.bounds.width - 1, selectionInDisplayLogical.x));
  const clampedY = Math.max(0, Math.min(display.bounds.height - 1, selectionInDisplayLogical.y));
  const maxW = Math.max(1, display.bounds.width - clampedX);
  const maxH = Math.max(1, display.bounds.height - clampedY);
  const clampedW = Math.max(1, Math.min(maxW, selectionInDisplayLogical.width));
  const clampedH = Math.max(1, Math.min(maxH, selectionInDisplayLogical.height));

  return {
    x: Math.round(clampedX * scale),
    y: Math.round(clampedY * scale),
    width: Math.max(1, Math.round(clampedW * scale)),
    height: Math.max(1, Math.round(clampedH * scale)),
  };
}

export function globalPointToDisplayLocalRect(
  cursorGlobal: { x: number; y: number },
  boxSize: { width: number; height: number },
  display: DisplayMetrics,
): LogicalRect {
  const localCenterX = cursorGlobal.x - display.bounds.x;
  const localCenterY = cursorGlobal.y - display.bounds.y;

  const width = Math.min(boxSize.width, display.bounds.width);
  const height = Math.min(boxSize.height, display.bounds.height);

  const rawX = Math.round(localCenterX - width / 2);
  const rawY = Math.round(localCenterY - height / 2);

  return {
    x: Math.max(0, Math.min(display.bounds.width - width, rawX)),
    y: Math.max(0, Math.min(display.bounds.height - height, rawY)),
    width,
    height,
  };
}

export function applyPixelBlurRegions(
  bitmap: Uint8Array,
  imgWidth: number,
  imgHeight: number,
  regions: LogicalRect[],
  blockSize = 12,
): Uint8Array {
  const out = new Uint8Array(bitmap);

  for (const region of regions) {
    const startX = Math.max(0, Math.floor(region.x));
    const startY = Math.max(0, Math.floor(region.y));
    const endX = Math.min(imgWidth, Math.ceil(region.x + region.width));
    const endY = Math.min(imgHeight, Math.ceil(region.y + region.height));

    for (let by = startY; by < endY; by += blockSize) {
      for (let bx = startX; bx < endX; bx += blockSize) {
        const bw = Math.min(blockSize, endX - bx);
        const bh = Math.min(blockSize, endY - by);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let aSum = 0;
        let count = 0;

        for (let y = by; y < by + bh; y += 1) {
          for (let x = bx; x < bx + bw; x += 1) {
            const idx = (y * imgWidth + x) * 4;
            rSum += out[idx] ?? 0;
            gSum += out[idx + 1] ?? 0;
            bSum += out[idx + 2] ?? 0;
            aSum += out[idx + 3] ?? 255;
            count += 1;
          }
        }

        if (count === 0) continue;
        const r = Math.round(rSum / count);
        const g = Math.round(gSum / count);
        const b = Math.round(bSum / count);
        const a = Math.round(aSum / count);

        for (let y = by; y < by + bh; y += 1) {
          for (let x = bx; x < bx + bw; x += 1) {
            const idx = (y * imgWidth + x) * 4;
            out[idx] = r;
            out[idx + 1] = g;
            out[idx + 2] = b;
            out[idx + 3] = a;
          }
        }
      }
    }
  }

  return out;
}

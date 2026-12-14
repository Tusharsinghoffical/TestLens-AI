export interface SeekEventDetail {
  offsetMs: number;
}

export function dispatchSeekEvent(offsetMs: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<SeekEventDetail>('seek', { detail: { offsetMs } }));
}

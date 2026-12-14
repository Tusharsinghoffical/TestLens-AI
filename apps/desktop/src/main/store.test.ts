import { describe, expect, it } from 'vitest';
import { DesktopStore } from './store';

describe('DesktopStore phase state machine', () => {
  it('allows valid lifecycle transitions', () => {
    const store = new DesktopStore();
    expect(store.getState().phase).toBe('idle');

    store.transition('ready', { sessionId: 's1' });
    expect(store.getState().phase).toBe('ready');

    store.transition('recording');
    store.transition('paused');
    store.transition('recording');
    store.transition('stopping');
    store.transition('uploading', { uploadProgressPct: 100 });
    store.transition('analysing');
    store.transition('done');
    expect(store.getState().phase).toBe('done');
  });

  it('rejects illegal transitions', () => {
    const store = new DesktopStore();
    expect(() => store.transition('recording')).toThrow(
      'Illegal phase transition: idle -> recording',
    );
    expect(() => store.transition('done')).toThrow('Illegal phase transition: idle -> done');
  });
});

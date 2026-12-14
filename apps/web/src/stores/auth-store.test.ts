import { describe, expect, it } from 'vitest';
import { createAuthStore } from './auth-store';

describe('createAuthStore', () => {
  it('initializes with server context and updates/clears auth', () => {
    const store = createAuthStore({
      user: { id: 'u1', email: 'qa@testlens.local', fullName: 'QA' },
      org: { id: 'o1', name: 'Demo Org', slug: 'demo-org' },
      role: 'tester',
    });

    expect(store.getState().role).toBe('tester');
    expect(store.getState().org?.name).toBe('Demo Org');

    store.getState().clearAuth();
    expect(store.getState().user).toBeNull();
    expect(store.getState().org).toBeNull();
    expect(store.getState().role).toBeNull();
  });
});

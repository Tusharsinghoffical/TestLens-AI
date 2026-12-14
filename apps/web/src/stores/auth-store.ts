import { createStore } from 'zustand/vanilla';
import type { OrgRole } from '@testlens/shared';
import type { AuthOrgSummary, AuthUserSummary } from '@/lib/auth/org';

export interface AuthState {
  user: AuthUserSummary | null;
  org: AuthOrgSummary | null;
  role: OrgRole | null;
  setAuth: (next: {
    user: AuthUserSummary | null;
    org: AuthOrgSummary | null;
    role: OrgRole | null;
  }) => void;
  clearAuth: () => void;
}

export type AuthStore = ReturnType<typeof createAuthStore>;

export function createAuthStore(initialState?: Partial<Pick<AuthState, 'user' | 'org' | 'role'>>) {
  return createStore<AuthState>((set) => ({
    user: initialState?.user ?? null,
    org: initialState?.org ?? null,
    role: initialState?.role ?? null,
    setAuth: (next) => set({ user: next.user, org: next.org, role: next.role }),
    clearAuth: () => set({ user: null, org: null, role: null }),
  }));
}

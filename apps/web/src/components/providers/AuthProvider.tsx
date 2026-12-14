'use client';

import { createContext, useContext, useRef, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { UserOrgContext } from '@/lib/auth/org';
import { createAuthStore, type AuthState, type AuthStore } from '@/stores/auth-store';

const AuthStoreContext = createContext<AuthStore | null>(null);

interface AuthProviderProps {
  initialAuth: UserOrgContext;
  children: ReactNode;
}

export function AuthProvider({ initialAuth, children }: AuthProviderProps) {
  const storeRef = useRef<AuthStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = createAuthStore(initialAuth);
  }

  return <AuthStoreContext.Provider value={storeRef.current}>{children}</AuthStoreContext.Provider>;
}

export function useAuth<T>(selector: (state: AuthState) => T): T {
  const store = useContext(AuthStoreContext);
  if (!store) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return useStore(store, selector);
}

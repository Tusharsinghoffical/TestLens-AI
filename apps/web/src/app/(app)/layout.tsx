import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/domain/AppShell';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { QueryProvider } from '@/components/providers/QueryProvider';
import { getCurrentUserOrgContext } from '@/lib/auth/org';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const authContext = await getCurrentUserOrgContext();
  if (!authContext) {
    redirect('/login');
  }

  return (
    <AuthProvider initialAuth={authContext}>
      <QueryProvider>
        <AppShell>{children}</AppShell>
      </QueryProvider>
    </AuthProvider>
  );
}

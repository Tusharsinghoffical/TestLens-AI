import { redirect } from 'next/navigation';
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient';
import { getCurrentUserOrgContext } from '@/lib/auth/org';

export default async function AdminPage() {
  const ctx = await getCurrentUserOrgContext();
  if (!ctx || ctx.role !== 'admin') {
    redirect('/dashboard');
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="text-sm text-muted">
          Manage members, AI usage, retention/budget settings, and audit logs.
        </p>
      </div>
      <AdminDashboardClient />
    </div>
  );
}

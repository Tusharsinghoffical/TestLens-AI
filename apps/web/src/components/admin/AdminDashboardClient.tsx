'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type {
  AiCostDailyRow,
  AnalysisMode,
  ApiResponse,
  AuditLogRow,
  ErrorEventRow,
  OrgRole,
} from '@testlens/shared';
import { DataTable } from '@/components/domain/DataTable';
import { StatCard } from '@/components/domain/StatCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface MemberItem {
  id: string;
  user_id: string;
  role: OrgRole;
  created_at: string;
  profiles: { email: string | null; full_name: string | null } | null;
}

interface UsagePayload {
  daily: AiCostDailyRow[];
  errorRate: number;
  p95LatencyMs: number;
  sessionsPerDay: Array<{ day: string; count: number }>;
}

interface OrgSettingsPayload {
  id: string;
  name: string;
  retention_days: number;
  monthly_ai_budget_usd: number;
  analysis_mode: AnalysisMode;
  max_concurrent_jobs: number;
  storage_quota_mb: number;
  delete_media_after_report: boolean;
  storageUsedBytes?: number;
}

const AUDIT_COLUMNS: ColumnDef<AuditLogRow, unknown>[] = [
  {
    accessorKey: 'created_at',
    header: 'Time',
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted">
        {new Date(row.original.created_at).toLocaleString()}
      </span>
    ),
  },
  { accessorKey: 'action', header: 'Action' },
  { accessorKey: 'target_type', header: 'Target' },
  {
    accessorKey: 'target_id',
    header: 'Target ID',
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted">{row.original.target_id ?? '—'}</span>
    ),
  },
];

const ERROR_COLUMNS: ColumnDef<ErrorEventRow, unknown>[] = [
  {
    accessorKey: 'created_at',
    header: 'Time',
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted">
        {new Date(row.original.created_at).toLocaleString()}
      </span>
    ),
  },
  { accessorKey: 'source', header: 'Source' },
  {
    accessorKey: 'message',
    header: 'Message',
    cell: ({ row }) => <span className="line-clamp-2 text-xs">{row.original.message}</span>,
  },
];

export function AdminDashboardClient() {
  const queryClient = useQueryClient();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrgRole>('tester');
  const [retentionDays, setRetentionDays] = useState<string>('');
  const [monthlyBudget, setMonthlyBudget] = useState<string>('');
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('standard');
  const [storageQuotaMb, setStorageQuotaMb] = useState<string>('1024');
  const [deleteMediaAfterReport, setDeleteMediaAfterReport] = useState(false);
  const [errorSourceFilter, setErrorSourceFilter] = useState<string>('all');

  const { data: members = [] } = useQuery({
    queryKey: ['admin', 'members'],
    staleTime: 30_000,
    queryFn: async () => {
      const res = await fetch('/api/admin/members');
      const json = (await res.json()) as ApiResponse<MemberItem[]>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
  });

  const { data: usage } = useQuery({
    queryKey: ['admin', 'usage'],
    staleTime: 30_000,
    queryFn: async () => {
      const res = await fetch('/api/admin/usage');
      const json = (await res.json()) as ApiResponse<UsagePayload>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
  });

  const { data: settings } = useQuery({
    queryKey: ['admin', 'settings'],
    staleTime: 30_000,
    queryFn: async () => {
      const res = await fetch('/api/admin/settings');
      const json = (await res.json()) as ApiResponse<OrgSettingsPayload>;
      if (!json.ok) throw new Error(json.error.message);
      setRetentionDays(String(json.data.retention_days));
      setMonthlyBudget(String(json.data.monthly_ai_budget_usd));
      setAnalysisMode(json.data.analysis_mode ?? 'standard');
      setStorageQuotaMb(String(json.data.storage_quota_mb ?? 1024));
      setDeleteMediaAfterReport(Boolean(json.data.delete_media_after_report));
      return json.data;
    },
  });

  const { data: auditLogs = [], isLoading: loadingAudit } = useQuery({
    queryKey: ['admin', 'audit-logs'],
    staleTime: 30_000,
    queryFn: async () => {
      const res = await fetch('/api/admin/audit-logs');
      const json = (await res.json()) as ApiResponse<AuditLogRow[]>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
  });

  const { data: errorEvents = [], isLoading: loadingErrors } = useQuery({
    queryKey: ['admin', 'errors', errorSourceFilter],
    staleTime: 30_000,
    queryFn: async () => {
      const qs = errorSourceFilter === 'all' ? '' : `?source=${errorSourceFilter}`;
      const res = await fetch(`/api/admin/errors${qs}`);
      const json = (await res.json()) as ApiResponse<ErrorEventRow[]>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
  });

  const inviteMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/admin/members', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      const json = (await res.json()) as ApiResponse<MemberItem>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
    onSuccess: () => {
      setInviteEmail('');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
      toast.success('Member invited');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Invite failed'),
  });

  const roleMutation = useMutation({
    mutationFn: async ({ id, role }: { id: string; role: OrgRole }) => {
      const res = await fetch(`/api/admin/members/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const json = (await res.json()) as ApiResponse<MemberItem>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
      toast.success('Member role updated');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Update failed'),
  });

  const removeMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/admin/members/${id}`, { method: 'DELETE' });
      const json = (await res.json()) as ApiResponse<{ removed: boolean }>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
      toast.success('Member removed');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Remove failed'),
  });

  const settingsMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          retentionDays: Number(retentionDays),
          monthlyAiBudgetUsd: Number(monthlyBudget),
          analysisMode,
          storageQuotaMb: Number(storageQuotaMb),
          deleteMediaAfterReport,
        }),
      });
      const json = (await res.json()) as ApiResponse<OrgSettingsPayload>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
      toast.success('Organization settings saved');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Save failed'),
  });

  const totalCost = (usage?.daily ?? []).reduce((a, r) => a + Number(r.total_cost_usd), 0);
  const totalCalls = (usage?.daily ?? []).reduce((a, r) => a + Number(r.calls), 0);

  return (
    <Tabs defaultValue="members" className="space-y-4">
      <TabsList>
        <TabsTrigger value="members">Members</TabsTrigger>
        <TabsTrigger value="usage">Usage</TabsTrigger>
        <TabsTrigger value="settings">Settings</TabsTrigger>
        <TabsTrigger value="audit">Audit Log</TabsTrigger>
        <TabsTrigger value="errors">Errors</TabsTrigger>
      </TabsList>

      <TabsContent value="members" className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Invite Member</CardTitle>
            <CardDescription>Add an admin or tester to your organization.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                inviteMutation.mutate();
              }}
              className="flex flex-col gap-3 sm:flex-row"
            >
              <Input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                aria-label="Member email"
                className="flex-1"
              />
              <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as OrgRole)}>
                <SelectTrigger className="w-full sm:w-36" aria-label="Member role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="tester">Tester</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
              <Button type="submit" disabled={inviteMutation.isPending}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Invite</span>
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Organization Members ({members.length})</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {members.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium text-text">
                    {m.profiles?.full_name || m.profiles?.email || m.user_id}
                  </p>
                  <p className="text-xs text-muted">{m.profiles?.email ?? m.user_id}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={m.role}
                    onValueChange={(nextRole) =>
                      roleMutation.mutate({ id: m.id, role: nextRole as OrgRole })
                    }
                  >
                    <SelectTrigger className="w-28" aria-label="Change member role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="tester">Tester</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${m.profiles?.email ?? m.id}`}
                    onClick={() => removeMutation.mutate(m.id)}
                  >
                    <Trash2 className="h-4 w-4 text-severity-critical" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="usage" className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-4">
          <StatCard title="AI Spend (90d)" value={`$${totalCost.toFixed(4)}`} />
          <StatCard title="AI Calls" value={totalCalls} />
          <StatCard title="Error Rate" value={`${((usage?.errorRate ?? 0) * 100).toFixed(1)}%`} />
          <StatCard title="p95 Latency" value={`${usage?.p95LatencyMs ?? 0}ms`} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Cost per Day &amp; Model</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-4">Day</th>
                  <th className="py-2 pr-4">Provider / Model</th>
                  <th className="py-2 pr-4">Calls</th>
                  <th className="py-2 pr-4">Errors</th>
                  <th className="py-2">Cost (USD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(usage?.daily ?? []).map((row, idx) => (
                  <tr key={`${row.day}-${row.model}-${idx}`}>
                    <td className="py-2 pr-4 font-mono text-xs">{row.day}</td>
                    <td className="py-2 pr-4">
                      {row.provider} / {row.model}
                    </td>
                    <td className="py-2 pr-4">{row.calls}</td>
                    <td className="py-2 pr-4">{row.error_count}</td>
                    <td className="py-2 font-mono text-xs">
                      ${Number(row.total_cost_usd).toFixed(6)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sessions per Day</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(usage?.sessionsPerDay ?? []).length === 0 ? (
              <p className="text-sm text-muted">No session activity recorded yet.</p>
            ) : (
              (usage?.sessionsPerDay ?? []).map((s) => (
                <div key={s.day} className="flex items-center gap-3 text-xs">
                  <span className="w-24 font-mono text-muted">{s.day}</span>
                  <div className="h-3 flex-1 rounded bg-bg">
                    <div
                      className="h-3 rounded bg-brand"
                      style={{ width: `${Math.min(100, s.count * 10)}%` }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono">{s.count}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="settings" className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Storage Quota Usage</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between text-xs text-muted">
                <span>
                  {((settings?.storageUsedBytes ?? 0) / (1024 * 1024)).toFixed(1)} MB used
                </span>
                <span>{settings?.storage_quota_mb ?? 1024} MB limit</span>
              </div>
              <Progress
                value={
                  ((settings?.storageUsedBytes ?? 0) /
                    ((settings?.storage_quota_mb ?? 1024) * 1024 * 1024)) *
                  100
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Monthly AI Budget Usage</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between text-xs text-muted">
                <span>${totalCost.toFixed(4)} spent</span>
                <span>${settings?.monthly_ai_budget_usd ?? 25} budget</span>
              </div>
              <Progress
                value={
                  (settings?.monthly_ai_budget_usd ?? 25) > 0
                    ? (totalCost / (settings?.monthly_ai_budget_usd ?? 25)) * 100
                    : 0
                }
              />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Organization Retention, Quotas &amp; Budget</CardTitle>
            <CardDescription>{settings?.name ?? 'Workspace'} policy controls.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                settingsMutation.mutate();
              }}
              className="max-w-md space-y-4"
            >
              <div>
                <label htmlFor="retention-days" className="block text-sm font-medium">
                  Retention Days
                </label>
                <Input
                  id="retention-days"
                  type="number"
                  min={1}
                  max={3650}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <label htmlFor="monthly-budget" className="block text-sm font-medium">
                  Monthly AI Budget (USD)
                </label>
                <Input
                  id="monthly-budget"
                  type="number"
                  min={0}
                  step="0.01"
                  value={monthlyBudget}
                  onChange={(e) => setMonthlyBudget(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <label htmlFor="org-analysis-mode" className="block text-sm font-medium">
                  Default Analysis Mode
                </label>
                <Select
                  value={analysisMode}
                  onValueChange={(v) => setAnalysisMode(v as AnalysisMode)}
                >
                  <SelectTrigger id="org-analysis-mode" className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="quick">Quick</SelectItem>
                    <SelectItem value="standard">Standard</SelectItem>
                    <SelectItem value="deep">Deep</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label htmlFor="storage-quota" className="block text-sm font-medium">
                  Storage Quota (MB)
                </label>
                <Input
                  id="storage-quota"
                  type="number"
                  min={100}
                  value={storageQuotaMb}
                  onChange={(e) => setStorageQuotaMb(e.target.value)}
                  className="mt-1"
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={deleteMediaAfterReport}
                  onCheckedChange={(v) => setDeleteMediaAfterReport(v === true)}
                />
                <span>Delete raw video/audio after report generation (keeps screenshots)</span>
              </label>
              <Button type="submit" disabled={settingsMutation.isPending}>
                {settingsMutation.isPending ? 'Saving...' : 'Save Settings'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="audit">
        <DataTable
          columns={AUDIT_COLUMNS}
          data={auditLogs}
          isLoading={loadingAudit}
          pageSize={20}
        />
      </TabsContent>

      <TabsContent value="errors" className="space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted">Recent error events across web, edge, and desktop.</p>
          <Select value={errorSourceFilter} onValueChange={setErrorSourceFilter}>
            <SelectTrigger className="w-40" aria-label="Filter errors by source">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              <SelectItem value="web">Web</SelectItem>
              <SelectItem value="edge">Edge</SelectItem>
              <SelectItem value="desktop">Desktop</SelectItem>
              <SelectItem value="extension">Extension</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <DataTable
          columns={ERROR_COLUMNS}
          data={errorEvents}
          isLoading={loadingErrors}
          pageSize={20}
        />
      </TabsContent>
    </Tabs>
  );
}

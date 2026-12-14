import { Bug, Clock, Video } from 'lucide-react';
import Link from 'next/link';
import type { SessionRow } from '@testlens/shared';
import { RecentSessionsTable } from '@/components/domain/RecentSessionsTable';
import { StartSessionDialog } from '@/components/domain/StartSessionDialog';
import { StatCard } from '@/components/domain/StatCard';
import { Button } from '@/components/ui/button';
import { getCurrentUserOrgContext } from '@/lib/auth/org';
import { createClient } from '@/lib/supabase/server';

interface DashboardStatsRow {
  sessions_count: number;
  open_issues_count: number;
  total_duration_sec: number;
}

export default async function DashboardPage() {
  const ctx = await getCurrentUserOrgContext();
  const supabase = await createClient();

  let stats: DashboardStatsRow = {
    sessions_count: 0,
    open_issues_count: 0,
    total_duration_sec: 0,
  };

  if (ctx?.org?.id) {
    const { data: rpcRows } = await supabase.rpc('get_dashboard_stats', {
      p_org_id: ctx.org.id,
    });
    if (Array.isArray(rpcRows) && rpcRows[0]) {
      stats = rpcRows[0] as DashboardStatsRow;
    }
  }

  const { data: recentSessions } = await supabase
    .from('sessions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(5)
    .returns<SessionRow[]>();

  const hoursRecorded = (Number(stats.total_duration_sec) / 3600).toFixed(1);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted">
            {ctx?.org?.name ?? 'Workspace'} overview and recent QA sessions.
          </p>
        </div>
        <StartSessionDialog />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Sessions"
          value={Number(stats.sessions_count)}
          hint="Total recorded sessions"
          icon={<Video className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="Open Issues"
          value={Number(stats.open_issues_count)}
          hint="Open & confirmed findings"
          icon={<Bug className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          title="Hours Recorded"
          value={`${hoursRecorded}h`}
          hint="Cumulative capture time"
          icon={<Clock className="h-4 w-4" aria-hidden="true" />}
        />
      </div>

      <section aria-labelledby="recent-sessions-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="recent-sessions-heading" className="text-lg font-semibold">
            Recent Sessions
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/sessions">View all</Link>
          </Button>
        </div>
        <RecentSessionsTable sessions={recentSessions ?? []} />
      </section>
    </div>
  );
}

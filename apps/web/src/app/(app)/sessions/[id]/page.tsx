import { notFound } from 'next/navigation';
import {
  formatMs,
  type AnalysisJobRow,
  type FindingRow,
  type IssueEvidenceRow,
  type IssueRow,
  type JobStepRow,
  type ReportRow,
  type SessionAssetRow,
  type SessionRow,
  type TranscriptSegmentRow,
} from '@testlens/shared';
import { StatusBadge } from '@/components/domain/StatusBadge';
import { AnalysisProgress } from '@/components/session/AnalysisProgress';
import { SessionDetailClient } from '@/components/session/SessionDetailClient';
import { createClient } from '@/lib/supabase/server';

interface SessionDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function SessionDetailPage({ params }: SessionDetailPageProps) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: session } = await supabase
    .from('sessions')
    .select('*')
    .eq('id', id)
    .maybeSingle<SessionRow>();

  if (!session) {
    notFound();
  }

  if (session.status === 'processing') {
    const [{ data: job }, { data: steps }] = await Promise.all([
      supabase
        .from('analysis_jobs')
        .select('*')
        .eq('session_id', id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle<AnalysisJobRow>(),
      supabase
        .from('job_steps')
        .select('*')
        .eq('session_id', id)
        .order('step_order', { ascending: true })
        .returns<JobStepRow[]>(),
    ]);

    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <SessionHeader session={session} />
        <AnalysisProgress sessionId={id} initialJob={job ?? null} initialSteps={steps ?? []} />
      </div>
    );
  }

  const [
    { data: report },
    { data: issues },
    { data: assets },
    { data: segments },
    { data: findings },
  ] = await Promise.all([
    supabase.from('reports').select('*').eq('session_id', id).maybeSingle<ReportRow>(),
    supabase
      .from('issues')
      .select('*')
      .eq('session_id', id)
      .order('at_ms', { ascending: true })
      .returns<IssueRow[]>(),
    supabase
      .from('session_assets')
      .select('*')
      .eq('session_id', id)
      .order('offset_ms', { ascending: true })
      .returns<SessionAssetRow[]>(),
    supabase
      .from('transcript_segments')
      .select('*')
      .eq('session_id', id)
      .order('start_ms', { ascending: true })
      .returns<TranscriptSegmentRow[]>(),
    supabase
      .from('findings')
      .select('*')
      .eq('session_id', id)
      .order('at_ms', { ascending: true })
      .returns<FindingRow[]>(),
  ]);

  const issueIds = (issues ?? []).map((i) => i.id);
  const evidenceByIssue: Record<string, IssueEvidenceRow[]> = {};
  if (issueIds.length > 0) {
    const { data: evRows } = await supabase
      .from('issue_evidence')
      .select('*')
      .in('issue_id', issueIds)
      .returns<IssueEvidenceRow[]>();

    for (const ev of evRows ?? []) {
      const list = evidenceByIssue[ev.issue_id] ?? [];
      list.push(ev);
      evidenceByIssue[ev.issue_id] = list;
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <SessionHeader session={session} />
      <SessionDetailClient
        sessionId={id}
        report={report ?? null}
        initialIssues={issues ?? []}
        evidenceByIssue={evidenceByIssue}
        assets={assets ?? []}
        segments={segments ?? []}
        findings={findings ?? []}
      />
    </div>
  );
}

function SessionHeader({ session }: { session: SessionRow }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight">{session.title}</h1>
          <StatusBadge status={session.status} />
        </div>
        <p className="text-sm text-muted">
          <span className="capitalize">{session.platform.replace(/_/g, ' ')}</span>
          {' • '}
          {new Date(session.created_at).toLocaleString()}
          {' • '}
          <span className="font-mono">
            {session.duration_sec !== null ? formatMs(session.duration_sec * 1000) : '00:00:00'}
          </span>
        </p>
      </div>
    </header>
  );
}

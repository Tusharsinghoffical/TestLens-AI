'use client';

import { RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { AnalysisJobRow, JobStepRow } from '@testlens/shared';
import { StatusBadge } from '@/components/domain/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { createClient } from '@/lib/supabase/client';

const STEP_LABELS: Record<string, string> = {
  transcribe: 'Transcribing meeting audio',
  frames: 'Analyzing video keyframes',
  shots: 'Inspecting QA screenshots',
  correlate: 'Correlating timeline evidence',
  dedupe: 'Deduplicating candidate issues',
  report: 'Writing evidence-linked report',
  finalize: 'Finalizing session',
};

interface AnalysisProgressProps {
  sessionId: string;
  initialJob: AnalysisJobRow | null;
  initialSteps: JobStepRow[];
}

export function AnalysisProgress({ sessionId, initialJob, initialSteps }: AnalysisProgressProps) {
  const router = useRouter();
  const [job, setJob] = useState<AnalysisJobRow | null>(initialJob);
  const [steps, setSteps] = useState<JobStepRow[]>(initialSteps);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`analysis-${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'analysis_jobs',
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const nextJob = payload.new as AnalysisJobRow;
          setJob(nextJob);
          if (nextJob.status === 'done') {
            router.refresh();
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'job_steps',
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const nextStep = payload.new as JobStepRow;
          setSteps((prev) => {
            const idx = prev.findIndex((s) => s.id === nextStep.id);
            if (idx === -1) return [...prev, nextStep].sort((a, b) => a.step_order - b.step_order);
            const copy = [...prev];
            copy[idx] = nextStep;
            return copy;
          });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [sessionId, router]);

  async function handleRetry() {
    setRetrying(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/analyze`, { method: 'POST' });
      if (!res.ok) {
        throw new Error('Failed to retry analysis');
      }
      toast.success('Analysis re-queued');
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setRetrying(false);
    }
  }

  const progress = job?.progress_pct ?? 0;
  const isFailed = job?.status === 'failed';

  return (
    <Card aria-live="polite">
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>AI Analysis Progress</CardTitle>
          <p className="mt-1 text-sm text-muted">
            {isFailed
              ? job?.last_error || 'Analysis failed. You can retry below.'
              : 'Processing audio, keyframes, and screenshots...'}
          </p>
        </div>
        {isFailed ? (
          <Button onClick={handleRetry} disabled={retrying} size="sm">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{retrying ? 'Retrying...' : 'Retry Analysis'}</span>
          </Button>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Overall progress</span>
            <span className="font-mono">{progress}%</span>
          </div>
          <Progress value={progress} aria-label="Overall analysis progress" />
        </div>

        <ul className="divide-y divide-border rounded-lg border border-border">
          {steps.map((step) => (
            <li key={step.id} className="flex items-center justify-between px-3 py-2.5 text-sm">
              <span>{STEP_LABELS[step.step_name] ?? step.step_name}</span>
              <StatusBadge status={step.status} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

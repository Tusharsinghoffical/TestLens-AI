'use client';

import { useMutation } from '@tanstack/react-query';
import { Camera, Check, CheckCircle2, Clock, Mic, Video, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  formatMs,
  type ApiResponse,
  type IssueEvidenceRow,
  type IssueRow,
  type IssueStatus,
} from '@testlens/shared';
import { SeverityBadge } from '@/components/domain/SeverityBadge';
import { StatusBadge } from '@/components/domain/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { dispatchSeekEvent } from '@/lib/events/seek';

interface IssueCardProps {
  issue: IssueRow;
  evidence: IssueEvidenceRow[];
  onStatusChanged?: (issueId: string, nextStatus: IssueStatus) => void;
}

export function IssueCard({ issue, evidence, onStatusChanged }: IssueCardProps) {
  const [status, setStatus] = useState<IssueStatus>(issue.status);

  const mutation = useMutation({
    mutationFn: async (nextStatus: IssueStatus) => {
      const res = await fetch(`/api/issues/${issue.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = (await res.json()) as ApiResponse<IssueRow>;
      if (!json.ok) {
        throw new Error(json.error.message);
      }
      return json.data;
    },
    onMutate: (nextStatus) => {
      const prev = status;
      setStatus(nextStatus);
      onStatusChanged?.(issue.id, nextStatus);
      return { prev };
    },
    onError: (err, _nextStatus, ctx) => {
      if (ctx?.prev) {
        setStatus(ctx.prev);
        onStatusChanged?.(issue.id, ctx.prev);
      }
      toast.error(err instanceof Error ? err.message : 'Failed to update issue');
    },
    onSuccess: (updated) => {
      toast.success(`Issue marked as ${updated.status}`);
    },
  });

  return (
    <Card>
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={issue.severity} />
            <StatusBadge status={status} />
            <span className="text-xs text-muted">
              Confidence {Math.round(issue.confidence * 100)}%
            </span>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => dispatchSeekEvent(issue.at_ms)}
            className="font-mono text-xs"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{formatMs(issue.at_ms)}</span>
          </Button>
        </div>

        <CardTitle className="text-base">{issue.title}</CardTitle>
      </CardHeader>

      <CardContent className="space-y-4 text-sm">
        <p className="text-text">{issue.description}</p>

        {issue.steps_to_reproduce.length > 0 ? (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Steps to Reproduce
            </p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-text">
              {issue.steps_to_reproduce.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        ) : null}

        {issue.suggested_fix ? (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Suggested Fix
            </p>
            <p className="mt-1 text-text">{issue.suggested_fix}</p>
          </div>
        ) : null}

        {evidence.length > 0 ? (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Evidence</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {evidence.map((ev) => {
                const isSegment = Boolean(ev.segment_id);
                const Icon = isSegment ? Mic : ev.asset_id ? Camera : Video;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => dispatchSeekEvent(ev.offset_ms)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 py-1 text-xs hover:bg-surface"
                  >
                    <Icon className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                    <span>{isSegment ? 'Speech' : 'Screenshot'}</span>
                    <span className="font-mono text-muted">{formatMs(ev.offset_ms)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          <Button
            type="button"
            size="sm"
            variant={status === 'confirmed' ? 'default' : 'outline'}
            disabled={mutation.isPending}
            onClick={() => mutation.mutate('confirmed')}
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Confirm</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={status === 'dismissed' ? 'secondary' : 'outline'}
            disabled={mutation.isPending}
            onClick={() => mutation.mutate('dismissed')}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dismiss</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={status === 'fixed' ? 'default' : 'outline'}
            disabled={mutation.isPending}
            onClick={() => mutation.mutate('fixed')}
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mark fixed</span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

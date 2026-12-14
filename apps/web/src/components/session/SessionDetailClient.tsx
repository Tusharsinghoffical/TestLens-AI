'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Camera, Search } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import {
  formatMs,
  type FindingRow,
  type IssueEvidenceRow,
  type IssueRow,
  type IssueStatus,
  type ReportRow,
  type SessionAssetRow,
  type TranscriptSegmentRow,
} from '@testlens/shared';
import { DataTable } from '@/components/domain/DataTable';
import { SeverityBadge } from '@/components/domain/SeverityBadge';
import { StatusBadge } from '@/components/domain/StatusBadge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { dispatchSeekEvent } from '@/lib/events/seek';

const EvidencePlayer = dynamic(() => import('./EvidencePlayer').then((m) => m.EvidencePlayer), {
  ssr: false,
  loading: () => <Skeleton className="h-80 w-full rounded-xl" />,
});

const ReportViewer = dynamic(() => import('./ReportViewer').then((m) => m.ReportViewer), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full rounded-xl" />,
});

interface SessionDetailClientProps {
  sessionId: string;
  report: ReportRow | null;
  initialIssues: IssueRow[];
  evidenceByIssue: Record<string, IssueEvidenceRow[]>;
  assets: SessionAssetRow[];
  segments: TranscriptSegmentRow[];
  findings: FindingRow[];
}

export function SessionDetailClient({
  sessionId,
  report,
  initialIssues,
  evidenceByIssue,
  assets,
  segments,
  findings,
}: SessionDetailClientProps) {
  const [issues, setIssues] = useState<IssueRow[]>(initialIssues);
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [lightboxShot, setLightboxShot] = useState<SessionAssetRow | null>(null);

  const videoAsset = useMemo(
    () =>
      assets.find((a) => a.kind === 'analysis_video') ??
      assets.find((a) => a.kind === 'recording') ??
      null,
    [assets],
  );

  const screenshots = useMemo(() => assets.filter((a) => a.kind === 'screenshot'), [assets]);

  const filteredSegments = useMemo(() => {
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter((s) => s.text.toLowerCase().includes(q));
  }, [segments, transcriptQuery]);

  const timelineItems = useMemo(() => {
    const items: Array<
      | { kind: 'segment'; id: string; atMs: number; title: string; detail: string }
      | {
          kind: 'finding';
          id: string;
          atMs: number;
          title: string;
          detail: string;
          finding: FindingRow;
        }
    > = [
      ...segments.map((s) => ({
        kind: 'segment' as const,
        id: s.id,
        atMs: s.start_ms,
        title: s.speaker ? `${s.speaker} spoke` : 'Speech',
        detail: s.text,
      })),
      ...findings.map((f) => ({
        kind: 'finding' as const,
        id: f.id,
        atMs: f.at_ms,
        title: f.title,
        detail: f.description,
        finding: f,
      })),
    ];
    return items.sort((a, b) => a.atMs - b.atMs);
  }, [segments, findings]);

  const issueColumns: ColumnDef<IssueRow, unknown>[] = useMemo(
    () => [
      {
        accessorKey: 'severity',
        header: 'Severity',
        cell: ({ row }) => <SeverityBadge severity={row.original.severity} />,
      },
      {
        accessorKey: 'title',
        header: 'Title',
        cell: ({ row }) => <span className="font-medium">{row.original.title}</span>,
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: 'at_ms',
        header: 'Time',
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => dispatchSeekEvent(row.original.at_ms)}
            className="font-mono text-xs"
          >
            {formatMs(row.original.at_ms)}
          </Button>
        ),
      },
    ],
    [],
  );

  function handleIssueStatusChanged(issueId: string, nextStatus: IssueStatus) {
    setIssues((prev) =>
      prev.map((item) => (item.id === issueId ? { ...item, status: nextStatus } : item)),
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <Tabs defaultValue="report">
          <TabsList className="flex-wrap">
            <TabsTrigger value="report">Report</TabsTrigger>
            <TabsTrigger value="issues">Issues ({issues.length})</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="transcript">Transcript</TabsTrigger>
            <TabsTrigger value="screenshots">Screenshots ({screenshots.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="report">
            <ReportViewer
              report={report}
              issues={issues}
              evidenceByIssue={evidenceByIssue}
              onIssueStatusChanged={handleIssueStatusChanged}
            />
          </TabsContent>

          <TabsContent value="issues">
            <DataTable columns={issueColumns} data={issues} pageSize={20} />
          </TabsContent>

          <TabsContent value="timeline">
            <div className="space-y-2 rounded-xl border border-border bg-surface p-4">
              {timelineItems.length === 0 ? (
                <p className="text-sm text-muted">No timeline events recorded.</p>
              ) : (
                timelineItems.map((item) => (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className="flex items-start justify-between gap-3 border-b border-border pb-2.5 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.kind === 'finding' ? (
                          <SeverityBadge severity={item.finding.severity} />
                        ) : (
                          <span className="rounded bg-bg px-2 py-0.5 text-xs text-muted">
                            Speech
                          </span>
                        )}
                        <span className="text-sm font-medium text-text">{item.title}</span>
                      </div>
                      <p className="text-xs text-muted">{item.detail}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => dispatchSeekEvent(item.atMs)}
                      className="shrink-0 font-mono text-xs"
                    >
                      {formatMs(item.atMs)}
                    </Button>
                  </div>
                ))
              )}
            </div>
          </TabsContent>

          <TabsContent value="transcript" className="space-y-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted"
                aria-hidden="true"
              />
              <Input
                value={transcriptQuery}
                onChange={(e) => setTranscriptQuery(e.target.value)}
                placeholder="Search transcript..."
                aria-label="Search transcript"
                className="pl-9"
              />
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-surface p-4">
              {filteredSegments.length === 0 ? (
                <p className="text-sm text-muted">No matching transcript segments.</p>
              ) : (
                filteredSegments.map((seg) => (
                  <div key={seg.id} className="flex items-start justify-between gap-3 text-sm">
                    <p className="text-text">{seg.text}</p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => dispatchSeekEvent(seg.start_ms)}
                      className="shrink-0 font-mono text-xs"
                    >
                      {formatMs(seg.start_ms)}
                    </Button>
                  </div>
                ))
              )}
            </div>
          </TabsContent>

          <TabsContent value="screenshots">
            {screenshots.length === 0 ? (
              <p className="rounded-xl border border-border bg-surface p-6 text-sm text-muted">
                No screenshots captured in this session.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {screenshots.map((shot) => (
                  <div
                    key={shot.id}
                    className="rounded-xl border border-border bg-surface p-3 space-y-2"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxShot(shot)}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <span className="flex items-center gap-2 text-sm font-medium text-text">
                        <Camera className="h-4 w-4 text-brand" aria-hidden="true" />
                        <span className="truncate">{shot.label || 'Screenshot'}</span>
                      </span>
                      <span className="font-mono text-xs text-muted">
                        {formatMs(shot.offset_ms)}
                      </span>
                    </button>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => dispatchSeekEvent(shot.offset_ms)}
                      >
                        Jump to timestamp
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <div>
        <EvidencePlayer
          sessionId={sessionId}
          videoAssetId={videoAsset?.id ?? null}
          issues={issues}
        />
      </div>

      <Dialog open={Boolean(lightboxShot)} onOpenChange={(open) => !open && setLightboxShot(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{lightboxShot?.label || 'Screenshot'}</DialogTitle>
          </DialogHeader>
          {lightboxShot ? (
            <div className="mt-3 space-y-3 text-sm">
              <p className="font-mono text-xs text-muted">
                Captured at {formatMs(lightboxShot.offset_ms)} ({lightboxShot.storage_path})
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  dispatchSeekEvent(lightboxShot.offset_ms);
                  setLightboxShot(null);
                }}
              >
                Seek video to {formatMs(lightboxShot.offset_ms)}
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

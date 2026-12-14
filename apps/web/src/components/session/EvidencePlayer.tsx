'use client';

import { Play, Video } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { formatMs, type ApiResponse, type IssueRow } from '@testlens/shared';
import { SeverityBadge } from '@/components/domain/SeverityBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { SeekEventDetail } from '@/lib/events/seek';

interface EvidencePlayerProps {
  sessionId: string;
  videoAssetId: string | null;
  issues: IssueRow[];
}

export function EvidencePlayer({ sessionId, videoAssetId, issues }: EvidencePlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(false);

  const ensureSignedUrl = useCallback(async (): Promise<string | null> => {
    if (signedUrl) return signedUrl;
    if (!videoAssetId) return null;

    setLoadingUrl(true);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/signed-url?assetId=${encodeURIComponent(videoAssetId)}`,
      );
      const json = (await res.json()) as ApiResponse<{ signedUrl: string }>;
      if (!json.ok) {
        throw new Error(json.error.message);
      }
      setSignedUrl(json.data.signedUrl);
      return json.data.signedUrl;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load video');
      return null;
    } finally {
      setLoadingUrl(false);
    }
  }, [sessionId, videoAssetId, signedUrl]);

  const seekToMs = useCallback(
    async (offsetMs: number) => {
      const url = await ensureSignedUrl();
      if (!url || !videoRef.current) return;

      const targetSec = Math.max(0, offsetMs / 1000);
      const video = videoRef.current;

      if (video.readyState >= 1) {
        video.currentTime = targetSec;
        void video.play().catch(() => undefined);
      } else {
        const onLoaded = () => {
          video.currentTime = targetSec;
          void video.play().catch(() => undefined);
          video.removeEventListener('loadedmetadata', onLoaded);
        };
        video.addEventListener('loadedmetadata', onLoaded);
      }
    },
    [ensureSignedUrl],
  );

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<SeekEventDetail>;
      if (typeof custom.detail?.offsetMs === 'number') {
        void seekToMs(custom.detail.offsetMs);
      }
    };
    window.addEventListener('seek', handler);
    return () => window.removeEventListener('seek', handler);
  }, [seekToMs]);

  return (
    <Card className="sticky top-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Video className="h-4 w-4 text-brand" aria-hidden="true" />
          <span>Evidence Player</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!videoAssetId ? (
          <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-border bg-bg text-sm text-muted">
            No video recording attached to this session.
          </div>
        ) : !signedUrl ? (
          <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-lg border border-border bg-bg p-4 text-center">
            <p className="text-xs text-muted">Signed media URL is fetched on demand.</p>
            <Button onClick={() => void ensureSignedUrl()} disabled={loadingUrl}>
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>{loadingUrl ? 'Loading video...' : 'Load & Play Recording'}</span>
            </Button>
          </div>
        ) : (
          <video
            ref={videoRef}
            src={signedUrl}
            controls
            preload="metadata"
            className="aspect-video w-full rounded-lg border border-border bg-black"
          />
        )}

        {issues.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Issue Markers</p>
            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {issues.map((issue) => (
                <button
                  key={issue.id}
                  type="button"
                  onClick={() => void seekToMs(issue.at_ms)}
                  className="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-bg px-2.5 py-1.5 text-left text-xs hover:bg-surface"
                >
                  <span className="truncate font-medium text-text">{issue.title}</span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <SeverityBadge severity={issue.severity} />
                    <span className="font-mono text-muted">{formatMs(issue.at_ms)}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

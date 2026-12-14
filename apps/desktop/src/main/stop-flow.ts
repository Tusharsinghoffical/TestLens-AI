import { app, dialog, Notification } from 'electron';
import path from 'node:path';
import { apiFetch } from './api';
import { getAccessToken, getWebUrl, refreshSession } from './auth';
import { postprocessSession } from './postprocess';
import { discardSessionDir, readManifest, updateManifestStatus } from './recorder';
import { openSafeExternalUrl } from './security';
import { desktopStore } from './store';
import { uploadFilesResumable, type UploadItem } from './uploader';

export interface StopFlowOptions {
  deleteLocalAfterUpload?: boolean;
  trimSilence?: boolean;
}

export async function runStopAndUploadFlow(
  sessionId: string,
  orgId: string,
  opts: StopFlowOptions = {},
): Promise<void> {
  const baseDir = app.getPath('userData');
  const endedAt = new Date().toISOString();

  // 1. Finalize manifest & update remote session status to uploading + ended_at
  await updateManifestStatus(baseDir, sessionId, 'uploading');
  if (desktopStore.canTransition('uploading')) {
    desktopStore.transition('uploading', { uploadProgressPct: 0 });
  }

  await apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'uploading', endedAt }),
  }).catch(() => undefined);

  // 2. Prompt user to leave the meeting (cannot close browser tab we did not open)
  const manifest = await readManifest(baseDir, sessionId);
  const leaveChoice = await dialog.showMessageBox({
    type: 'info',
    buttons: ['Continue Upload', 'Open Meeting Tab to Leave'],
    defaultId: 0,
    message: 'Recording stopped',
    detail:
      'TestLens AI cannot close a browser tab it did not open. Please leave the meeting if you have not already.',
  });
  if (leaveChoice.response === 1 && manifest?.meetingUrl) {
    await openSafeExternalUrl(manifest.meetingUrl);
  }

  // 3. Post-process with ffmpeg at low priority
  let processed = {
    recordingSegments: [] as string[],
    analysisVideoPath: null as string | null,
    audioChunks: [] as string[],
    keyframes: [] as string[],
  };
  try {
    processed = await postprocessSession(baseDir, sessionId, {
      trimSilence: opts.trimSilence,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Post-processing failed';
    if (msg.startsWith('DISK_FULL:')) {
      desktopStore.transition('error', { errorMessage: msg });
      throw err;
    }
    // If ffmpeg is unavailable in dev, continue uploading raw chunks/screenshots
  }

  const items: UploadItem[] = [];

  processed.recordingSegments.forEach((p, idx) => {
    items.push({
      localPath: p,
      bucket: 'recordings',
      storagePath: `${orgId}/${sessionId}/recording/${path.basename(p)}`,
      kind: 'recording',
      mimeType: 'video/webm',
      offsetMs: idx * 600_000,
    });
  });

  if (processed.analysisVideoPath) {
    items.push({
      localPath: processed.analysisVideoPath,
      bucket: 'recordings',
      storagePath: `${orgId}/${sessionId}/analysis_video/analysis.mp4`,
      kind: 'analysis_video',
      mimeType: 'video/mp4',
      offsetMs: 0,
    });
  }

  processed.audioChunks.forEach((p, idx) => {
    items.push({
      localPath: p,
      bucket: 'recordings',
      storagePath: `${orgId}/${sessionId}/audio_chunk/${path.basename(p)}`,
      kind: 'audio_chunk',
      mimeType: 'audio/ogg',
      offsetMs: idx * 600_000,
    });
  });

  processed.keyframes.forEach((p, idx) => {
    items.push({
      localPath: p,
      bucket: 'screenshots',
      storagePath: `${orgId}/${sessionId}/keyframe/${path.basename(p)}`,
      kind: 'keyframe',
      mimeType: 'image/jpeg',
      offsetMs: idx * 3_000,
    });
  });

  for (const marker of manifest?.markers ?? []) {
    if (marker.kind === 'screenshot' && marker.path) {
      items.push({
        localPath: marker.path,
        bucket: 'screenshots',
        storagePath: `${orgId}/${sessionId}/screenshot/${path.basename(marker.path)}`,
        kind: 'screenshot',
        mimeType: 'image/png',
        offsetMs: marker.offsetMs,
        label: marker.label,
      });
    }
  }

  // 4 & 5. Resumable TUS upload (6MB chunks, 3 parallel) + register each asset
  const supabaseUrl = (process.env['NEXT_PUBLIC_SUPABASE_URL'] || '').replace(/\/+$/, '');
  const tusEndpoint = `${supabaseUrl}/storage/v1/upload/resumable`;

  if (supabaseUrl && items.length > 0) {
    await uploadFilesResumable(items, {
      endpoint: tusEndpoint,
      concurrency: 3,
      getToken: async () => getAccessToken() ?? '',
      refreshToken: async () => {
        const ok = await refreshSession();
        return ok ? getAccessToken() : null;
      },
      onProgress(totalPct) {
        if (desktopStore.getState().phase === 'uploading') {
          desktopStore.transition('uploading', { uploadProgressPct: totalPct });
        }
      },
      async onFileSuccess(item, sizeBytes) {
        await apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}/assets`, {
          method: 'POST',
          body: JSON.stringify({
            kind: item.kind,
            storagePath: item.storagePath,
            mimeType: item.mimeType,
            sizeBytes,
            offsetMs: item.offsetMs,
            label: item.label,
          }),
        });
      },
    });
  }

  await updateManifestStatus(baseDir, sessionId, 'done');

  // Trigger analysis
  if (desktopStore.canTransition('analysing')) {
    desktopStore.transition('analysing');
  }
  await apiFetch(`/api/sessions/${encodeURIComponent(sessionId)}/analyze`, {
    method: 'POST',
  }).catch(() => undefined);

  if (desktopStore.canTransition('done')) {
    desktopStore.transition('done');
  }

  // 6. OS Notification & open AI Panel in browser
  const sessionUrl = `${getWebUrl()}/sessions/${encodeURIComponent(sessionId)}`;
  if (Notification.isSupported()) {
    const notif = new Notification({
      title: 'TestLens AI — Upload Complete',
      body: 'AI analysis started. Click to open the session report.',
    });
    notif.on('click', () => {
      void openSafeExternalUrl(sessionUrl);
    });
    notif.show();
  }
  await openSafeExternalUrl(sessionUrl);

  if (opts.deleteLocalAfterUpload) {
    await discardSessionDir(baseDir, sessionId);
  }
}

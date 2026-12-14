import type { DesktopApi } from '../../preload/index';
import { OfflineVoiceSpotter } from './voice';

declare global {
  interface Window {
    api: DesktopApi;
  }
}

let mediaRecorder: MediaRecorder | null = null;
let displayStream: MediaStream | null = null;
let micStream: MediaStream | null = null;
let audioCtx: AudioContext | null = null;
let voiceSpotter: OfflineVoiceSpotter | null = null;
let activeSessionId = '';
let t0 = 0;
let chunkIndex = 0;

export function nowMs(): number {
  return Math.max(0, Math.round(performance.now() - t0));
}

function selectMimeType(): string {
  const preferred = 'video/webm;codecs=vp9,opus';
  if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(preferred)) {
    return preferred;
  }
  return 'video/webm';
}

async function startCapture(sessionId: string): Promise<void> {
  activeSessionId = sessionId;
  chunkIndex = 0;

  displayStream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { ideal: 15, max: 15 } },
    audio: true,
  });

  const videoTrack = displayStream.getVideoTracks()[0];
  if (!videoTrack) {
    throw new Error('No display video track available');
  }

  videoTrack.addEventListener('ended', () => {
    void window.api.notifyRecorderEnded(activeSessionId);
  });

  micStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
    },
    video: false,
  });

  // Mix system audio + mic into one audio track via WebAudio
  audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();

  if (displayStream.getAudioTracks().length > 0) {
    const sysSrc = audioCtx.createMediaStreamSource(
      new MediaStream(displayStream.getAudioTracks()),
    );
    sysSrc.connect(dest);
  }

  if (micStream.getAudioTracks().length > 0) {
    const micSrc = audioCtx.createMediaStreamSource(micStream);
    micSrc.connect(dest);
  }

  const combined = new MediaStream([videoTrack, ...dest.stream.getAudioTracks()]);

  t0 = performance.now();
  mediaRecorder = new MediaRecorder(combined, {
    mimeType: selectMimeType(),
    videoBitsPerSecond: 1_500_000,
  });

  mediaRecorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      const idx = chunkIndex;
      chunkIndex += 1;
      const offsetMs = nowMs();
      void event.data.arrayBuffer().then((buf) => {
        void window.api.appendRecorderChunk({
          sessionId: activeSessionId,
          index: idx,
          offsetMs,
          bytes: new Uint8Array(buf),
        });
      });
    }
  };

  mediaRecorder.start(10_000); // 10-second timeslice

  const voiceSettings = await window.api.getVoiceSettings().catch(() => ({
    enabled: true,
    deviceId: '',
  }));
  if (voiceSettings.enabled && micStream) {
    voiceSpotter = new OfflineVoiceSpotter();
    void voiceSpotter.start(micStream, '/models/vosk-model-small-en-us-0.15.tar.gz', {
      onPhrase: (text) => {
        void window.api.reportVoicePhrase(activeSessionId, text, nowMs());
      },
      onActivity: (active) => {
        void window.api.reportVoiceActivity(active);
      },
      onFallbackMode: (reason) => {
        void window.api.reportVoiceFallback(reason);
      },
    });
  }

  void window.api.notifyRecorderStarted(activeSessionId);
}

async function stopCapture(): Promise<void> {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    await new Promise<void>((resolve) => {
      const rec = mediaRecorder!;
      rec.addEventListener('stop', () => resolve(), { once: true });
      rec.stop();
    });
  }

  displayStream?.getTracks().forEach((t) => t.stop());
  micStream?.getTracks().forEach((t) => t.stop());
  await voiceSpotter?.stop();
  await audioCtx?.close().catch(() => undefined);

  voiceSpotter = null;
  mediaRecorder = null;
  displayStream = null;
  micStream = null;
  audioCtx = null;
}

window.api.onRecorderControl((msg) => {
  if (msg.action === 'start') {
    void startCapture(msg.sessionId).catch((err: unknown) => {
      const text = err instanceof Error ? err.message : 'Recorder failed to start';
      void window.api.notifyRecorderError(msg.sessionId, text);
    });
  } else if (msg.action === 'pause') {
    if (mediaRecorder?.state === 'recording') {
      mediaRecorder.pause();
    }
  } else if (msg.action === 'resume') {
    if (mediaRecorder?.state === 'paused') {
      mediaRecorder.resume();
    }
  } else if (msg.action === 'mute') {
    micStream?.getAudioTracks().forEach((t) => {
      t.enabled = false;
    });
  } else if (msg.action === 'unmute') {
    micStream?.getAudioTracks().forEach((t) => {
      t.enabled = true;
    });
  } else if (msg.action === 'stop') {
    void stopCapture();
  } else if (msg.action === 'ptt' && micStream && voiceSpotter) {
    void voiceSpotter.recordPushToTalk3s(micStream).then((bytes) => {
      void window.api.transcribePushToTalk(activeSessionId, bytes, nowMs());
    });
  }
});

import { createModel } from 'vosk-browser';
import { VOICE_GRAMMAR_WORDS } from '../../main/voice-parser';

export interface VoiceSpotterCallbacks {
  onPhrase: (text: string) => void;
  onActivity: (active: boolean) => void;
  onFallbackMode: (reason: string) => void;
}

export class OfflineVoiceSpotter {
  private audioCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private fallbackMode = false;

  async start(
    micStream: MediaStream,
    modelUrl: string,
    callbacks: VoiceSpotterCallbacks,
  ): Promise<void> {
    this.audioCtx = new AudioContext({ sampleRate: 16_000 });
    const source = this.audioCtx.createMediaStreamSource(micStream);

    // Mic activity meter (runs on micStream only, never on meeting audio)
    const analyser = this.audioCtx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const levelBuf = new Uint8Array(analyser.frequencyBinCount);
    const activityInterval = setInterval(() => {
      if (!this.audioCtx) {
        clearInterval(activityInterval);
        return;
      }
      analyser.getByteTimeDomainData(levelBuf);
      let peak = 0;
      for (const v of levelBuf) {
        peak = Math.max(peak, Math.abs(v - 128));
      }
      callbacks.onActivity(peak > 8);
    }, 200);

    try {
      const model = await createModel(modelUrl);
      const recognizer = new model.KaldiRecognizer(
        16_000,
        JSON.stringify([...VOICE_GRAMMAR_WORDS]),
      );

      recognizer.on('result', (message) => {
        const resultText =
          typeof message === 'object' && message && 'result' in message
            ? String((message as { result?: { text?: string } }).result?.text ?? '')
            : '';
        if (resultText.trim()) {
          callbacks.onPhrase(resultText.trim());
        }
      });

      this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
      this.processor.onaudioprocess = (event) => {
        try {
          recognizer.acceptWaveform(event.inputBuffer);
        } catch {
          // Ignore transient recognizer errors
        }
      };

      source.connect(this.processor);
      this.processor.connect(this.audioCtx.destination);
      this.fallbackMode = false;
    } catch (err) {
      this.fallbackMode = true;
      callbacks.onFallbackMode(
        err instanceof Error ? err.message : 'Vosk model failed to load; push-to-talk active',
      );
    }
  }

  isFallbackMode(): boolean {
    return this.fallbackMode;
  }

  async recordPushToTalk3s(micStream: MediaStream): Promise<Uint8Array> {
    const recorder = new MediaRecorder(micStream, { mimeType: 'audio/webm' });
    const chunks: Blob[] = [];

    return new Promise<Uint8Array>((resolve) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        void blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)));
      };
      recorder.start();
      setTimeout(() => {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, 3_000);
    });
  }

  async stop(): Promise<void> {
    this.processor?.disconnect();
    this.processor = null;
    await this.audioCtx?.close().catch(() => undefined);
    this.audioCtx = null;
  }
}

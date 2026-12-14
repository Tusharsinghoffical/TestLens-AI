import { getEnv } from './env';
import type { Candidate, Task } from './types';

function modelEnv(key: string, fallback: string): string {
  const val = getEnv(key)?.trim();
  return val && val.length > 0 ? val : fallback;
}

export function isOllamaEnabled(): boolean {
  return getEnv('OLLAMA_ENABLED')?.toLowerCase() === 'true';
}

export function getCandidatesForTask(task: Task): Candidate[] {
  const geminiVision = modelEnv('GEMINI_MODEL_VISION', 'gemini-2.5-flash');
  const geminiReasoning = modelEnv('GEMINI_MODEL_REASONING', 'gemini-2.5-pro');
  const groqFast = modelEnv('GROQ_MODEL_FAST', 'llama-3.3-70b-versatile');
  const groqVision = modelEnv('GROQ_MODEL_VISION', 'llama-3.2-90b-vision-preview');
  const groqWhisper = modelEnv('GROQ_MODEL_WHISPER', 'whisper-large-v3-turbo');
  const ollamaModel = modelEnv('OLLAMA_MODEL', 'llama3.2');

  const table: Record<Task, Candidate[]> = {
    vision_frames: [
      { provider: 'gemini', model: geminiVision, timeoutMs: 30_000 },
      { provider: 'groq', model: groqVision, timeoutMs: 25_000 },
      { provider: 'ollama', model: ollamaModel, timeoutMs: 45_000 },
    ],
    vision_screenshot: [
      { provider: 'gemini', model: geminiVision, timeoutMs: 25_000 },
      { provider: 'groq', model: groqVision, timeoutMs: 25_000 },
      { provider: 'ollama', model: ollamaModel, timeoutMs: 45_000 },
    ],
    correlate: [
      { provider: 'gemini', model: geminiReasoning, timeoutMs: 45_000 },
      { provider: 'groq', model: groqFast, timeoutMs: 25_000 },
      { provider: 'ollama', model: ollamaModel, timeoutMs: 60_000 },
    ],
    report: [
      { provider: 'gemini', model: geminiReasoning, timeoutMs: 60_000 },
      { provider: 'groq', model: groqFast, timeoutMs: 30_000 },
      { provider: 'ollama', model: ollamaModel, timeoutMs: 60_000 },
    ],
    fast_text: [
      { provider: 'groq', model: groqFast, timeoutMs: 15_000 },
      { provider: 'gemini', model: geminiVision, timeoutMs: 20_000 },
      { provider: 'ollama', model: ollamaModel, timeoutMs: 30_000 },
    ],
    json_repair: [
      { provider: 'groq', model: groqFast, timeoutMs: 15_000 },
      { provider: 'gemini', model: geminiVision, timeoutMs: 20_000 },
      { provider: 'ollama', model: ollamaModel, timeoutMs: 30_000 },
    ],
    transcribe: [{ provider: 'groq', model: groqWhisper, timeoutMs: 60_000 }],
  };

  const candidates = table[task];
  if (isOllamaEnabled()) {
    return candidates;
  }
  return candidates.filter((c) => c.provider !== 'ollama');
}

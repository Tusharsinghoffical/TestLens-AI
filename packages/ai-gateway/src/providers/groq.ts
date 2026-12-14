import { getEnv } from '../env';
import {
  isRetryableStatus,
  ProviderError,
  type AudioInput,
  type InlineImage,
  type ProviderResponse,
} from '../types';

export interface GroqChatInput {
  model: string;
  systemPrompt?: string;
  prompt: string;
  images?: InlineImage[];
  jsonMode?: boolean;
  timeoutMs: number;
}

export interface GroqTranscribeInput {
  model: string;
  audio: AudioInput;
  prompt?: string;
  timeoutMs: number;
}

interface GroqChatJson {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}

interface GroqWhisperJson {
  text?: string;
  segments?: Array<{
    id?: number;
    start?: number;
    end?: number;
    text?: string;
  }>;
}

function getGroqKey(): string {
  const apiKey = getEnv('GROQ_API_KEY');
  if (!apiKey) {
    throw new ProviderError('GROQ_API_KEY is not configured', {
      retryable: false,
      code: 'MISSING_API_KEY',
    });
  }
  return apiKey;
}

export async function callGroqChat(input: GroqChatInput): Promise<ProviderResponse> {
  const apiKey = getGroqKey();

  const messages: Array<Record<string, unknown>> = [];
  if (input.systemPrompt) {
    messages.push({ role: 'system', content: input.systemPrompt });
  }

  if (input.images && input.images.length > 0) {
    const content: Array<Record<string, unknown>> = [{ type: 'text', text: input.prompt }];
    for (const img of input.images) {
      content.push({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.base64Data}` },
      });
    }
    messages.push({ role: 'user', content });
  } else {
    messages.push({ role: 'user', content: input.prompt });
  }

  let response: Response;
  try {
    response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: input.model,
        messages,
        temperature: 0.2,
        ...(input.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: AbortSignal.timeout(input.timeoutMs),
    });
  } catch (err) {
    throw new ProviderError(err instanceof Error ? err.message : 'Groq request failed', {
      retryable: true,
      code: 'NETWORK_OR_TIMEOUT',
    });
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new ProviderError(`Groq HTTP ${response.status}: ${errText.slice(0, 200)}`, {
      status: response.status,
      retryable: isRetryableStatus(response.status),
    });
  }

  const json = (await response.json()) as GroqChatJson;
  const text = json.choices?.[0]?.message?.content ?? '';
  if (!text) {
    throw new ProviderError('Groq returned empty response content', {
      retryable: true,
      code: 'EMPTY_RESPONSE',
    });
  }

  return {
    text,
    inputTokens: json.usage?.prompt_tokens ?? 0,
    outputTokens: json.usage?.completion_tokens ?? 0,
  };
}

export async function callGroqTranscribe(input: GroqTranscribeInput): Promise<ProviderResponse> {
  const apiKey = getGroqKey();

  const form = new FormData();
  const blobBytes = new Uint8Array(input.audio.bytes.byteLength);
  blobBytes.set(input.audio.bytes);
  const blob = new Blob([blobBytes], { type: input.audio.mimeType });
  form.append('file', blob, input.audio.filename);
  form.append('model', input.model);
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');
  if (input.audio.language) {
    form.append('language', input.audio.language);
  }
  if (input.prompt) {
    form.append('prompt', input.prompt);
  }

  let response: Response;
  try {
    response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: AbortSignal.timeout(input.timeoutMs),
    });
  } catch (err) {
    throw new ProviderError(err instanceof Error ? err.message : 'Groq Whisper request failed', {
      retryable: true,
      code: 'NETWORK_OR_TIMEOUT',
    });
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new ProviderError(`Groq Whisper HTTP ${response.status}: ${errText.slice(0, 200)}`, {
      status: response.status,
      retryable: isRetryableStatus(response.status),
    });
  }

  const json = (await response.json()) as GroqWhisperJson;
  return {
    text: JSON.stringify({
      text: json.text ?? '',
      segments: json.segments ?? [],
    }),
    inputTokens: 0,
    outputTokens: 0,
  };
}

import { getEnv } from '../env';
import {
  isRetryableStatus,
  ProviderError,
  type InlineImage,
  type ProviderResponse,
} from '../types';

export interface OllamaCallInput {
  model: string;
  systemPrompt?: string;
  prompt: string;
  images?: InlineImage[];
  jsonMode?: boolean;
  timeoutMs: number;
}

interface OllamaChatJson {
  message?: {
    content?: string;
  };
  prompt_eval_count?: number;
  eval_count?: number;
}

export async function callOllama(input: OllamaCallInput): Promise<ProviderResponse> {
  const baseUrl = (getEnv('OLLAMA_BASE_URL') || 'http://127.0.0.1:11434').replace(/\/+$/, '');

  const messages: Array<Record<string, unknown>> = [];
  if (input.systemPrompt) {
    messages.push({ role: 'system', content: input.systemPrompt });
  }

  messages.push({
    role: 'user',
    content: input.prompt,
    ...(input.images && input.images.length > 0
      ? { images: input.images.map((img) => img.base64Data) }
      : {}),
  });

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: input.model,
        messages,
        stream: false,
        ...(input.jsonMode ? { format: 'json' } : {}),
      }),
      signal: AbortSignal.timeout(input.timeoutMs),
    });
  } catch (err) {
    throw new ProviderError(err instanceof Error ? err.message : 'Ollama request failed', {
      retryable: true,
      code: 'NETWORK_OR_TIMEOUT',
    });
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new ProviderError(`Ollama HTTP ${response.status}: ${errText.slice(0, 200)}`, {
      status: response.status,
      retryable: isRetryableStatus(response.status),
    });
  }

  const json = (await response.json()) as OllamaChatJson;
  const text = json.message?.content ?? '';
  if (!text) {
    throw new ProviderError('Ollama returned empty response content', {
      retryable: true,
      code: 'EMPTY_RESPONSE',
    });
  }

  return {
    text,
    inputTokens: json.prompt_eval_count ?? 0,
    outputTokens: json.eval_count ?? 0,
  };
}

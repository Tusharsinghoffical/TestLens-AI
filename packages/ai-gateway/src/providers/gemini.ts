import { getEnv } from '../env';
import {
  isRetryableStatus,
  ProviderError,
  type InlineImage,
  type ProviderResponse,
} from '../types';

export interface GeminiCallInput {
  model: string;
  systemPrompt?: string;
  prompt: string;
  images?: InlineImage[];
  jsonMode?: boolean;
  timeoutMs: number;
}

interface GeminiResponseJson {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

export async function callGemini(input: GeminiCallInput): Promise<ProviderResponse> {
  const apiKey = getEnv('GEMINI_API_KEY');
  if (!apiKey) {
    throw new ProviderError('GEMINI_API_KEY is not configured', {
      retryable: false,
      code: 'MISSING_API_KEY',
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    input.model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const parts: Array<Record<string, unknown>> = [{ text: input.prompt }];
  for (const image of input.images ?? []) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.base64Data,
      },
    });
  }

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      ...(input.jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  if (input.systemPrompt) {
    body['systemInstruction'] = { parts: [{ text: input.systemPrompt }] };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(input.timeoutMs),
    });
  } catch (err) {
    throw new ProviderError(err instanceof Error ? err.message : 'Gemini request failed', {
      retryable: true,
      code: 'NETWORK_OR_TIMEOUT',
    });
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new ProviderError(`Gemini HTTP ${response.status}: ${errText.slice(0, 200)}`, {
      status: response.status,
      retryable: isRetryableStatus(response.status),
    });
  }

  const json = (await response.json()) as GeminiResponseJson;
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  if (!text) {
    throw new ProviderError('Gemini returned empty response text', {
      retryable: true,
      code: 'EMPTY_RESPONSE',
    });
  }

  return {
    text,
    inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
  };
}

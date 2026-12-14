import { afterEach, describe, expect, it, vi } from 'vitest';
import { callGemini } from './providers/gemini';
import { callGroqChat, callGroqTranscribe } from './providers/groq';
import { callOllama } from './providers/ollama';

describe('providers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env['GEMINI_API_KEY'];
    delete process.env['GROQ_API_KEY'];
    delete process.env['OLLAMA_BASE_URL'];
  });

  it('callGemini throws non-retryable when GEMINI_API_KEY is missing', async () => {
    await expect(
      callGemini({ model: 'gemini-2.5-flash', prompt: 'hi', timeoutMs: 1000 }),
    ).rejects.toMatchObject({ retryable: false, code: 'MISSING_API_KEY' });
  });

  it('callGemini sends inline images, systemInstruction, and parses usage', async () => {
    process.env['GEMINI_API_KEY'] = 'gem-key';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
          usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 4 },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await callGemini({
      model: 'gemini-2.5-flash',
      systemPrompt: 'sys',
      prompt: 'analyze',
      images: [{ mimeType: 'image/jpeg', base64Data: 'AAAA' }],
      jsonMode: true,
      timeoutMs: 1000,
    });

    expect(res).toEqual({ text: '{"ok":true}', inputTokens: 12, outputTokens: 4 });
    const reqInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(reqInit.body as string) as Record<string, unknown>;
    expect(body['systemInstruction']).toBeDefined();
  });

  it('callGemini handles HTTP error and empty response', async () => {
    process.env['GEMINI_API_KEY'] = 'gem-key';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('bad', { status: 429 })));
    await expect(
      callGemini({ model: 'gemini-2.5-flash', prompt: 'hi', timeoutMs: 1000 }),
    ).rejects.toMatchObject({ status: 429, retryable: true });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [] }), { status: 200 })),
    );
    await expect(
      callGemini({ model: 'gemini-2.5-flash', prompt: 'hi', timeoutMs: 1000 }),
    ).rejects.toMatchObject({ code: 'EMPTY_RESPONSE', retryable: true });
  });

  it('callGroqChat handles vision images, HTTP error, and empty response', async () => {
    process.env['GROQ_API_KEY'] = 'groq-key';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'ok' } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await callGroqChat({
      model: 'llama-3.2-90b-vision-preview',
      systemPrompt: 'sys',
      prompt: 'describe',
      images: [{ mimeType: 'image/png', base64Data: 'BBBB' }],
      jsonMode: true,
      timeoutMs: 1000,
    });
    expect(res).toEqual({ text: 'ok', inputTokens: 10, outputTokens: 5 });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    await expect(callGroqChat({ model: 'm', prompt: 'p', timeoutMs: 1000 })).rejects.toMatchObject({
      code: 'NETWORK_OR_TIMEOUT',
      retryable: true,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [] }), { status: 200 })),
    );
    await expect(callGroqChat({ model: 'm', prompt: 'p', timeoutMs: 1000 })).rejects.toMatchObject({
      code: 'EMPTY_RESPONSE',
    });
  });

  it('callGroqTranscribe posts multipart audio and handles errors', async () => {
    process.env['GROQ_API_KEY'] = 'groq-key';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            text: 'hello world',
            segments: [{ id: 0, start: 0, end: 1.5, text: 'hello world' }],
          }),
          { status: 200 },
        ),
      ),
    );

    const res = await callGroqTranscribe({
      model: 'whisper-large-v3-turbo',
      audio: {
        bytes: new Uint8Array([1, 2, 3]),
        mimeType: 'audio/ogg',
        filename: 'chunk.ogg',
        language: 'en',
      },
      prompt: 'context',
      timeoutMs: 1000,
    });
    expect(JSON.parse(res.text)).toMatchObject({
      text: 'hello world',
      segments: [{ id: 0, start: 0, end: 1.5, text: 'hello world' }],
    });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('err', { status: 503 })));
    await expect(
      callGroqTranscribe({
        model: 'whisper-large-v3-turbo',
        audio: { bytes: new Uint8Array([1]), mimeType: 'audio/ogg', filename: 'a.ogg' },
        timeoutMs: 1000,
      }),
    ).rejects.toMatchObject({ status: 503, retryable: true });
  });

  it('callOllama sends chat request, handles errors and empty content', async () => {
    process.env['OLLAMA_BASE_URL'] = 'http://localhost:11434/';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            message: { content: '{"result":1}' },
            prompt_eval_count: 8,
            eval_count: 3,
          }),
          { status: 200 },
        ),
      ),
    );

    const res = await callOllama({
      model: 'llama3.2',
      systemPrompt: 'sys',
      prompt: 'test',
      images: [{ mimeType: 'image/jpeg', base64Data: 'CCCC' }],
      jsonMode: true,
      timeoutMs: 1000,
    });
    expect(res).toEqual({ text: '{"result":1}', inputTokens: 8, outputTokens: 3 });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('fail', { status: 500 })));
    await expect(
      callOllama({ model: 'llama3.2', prompt: 'test', timeoutMs: 1000 }),
    ).rejects.toMatchObject({ status: 500, retryable: true });

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ message: { content: '' } }), { status: 200 }),
        ),
    );
    await expect(
      callOllama({ model: 'llama3.2', prompt: 'test', timeoutMs: 1000 }),
    ).rejects.toMatchObject({ code: 'EMPTY_RESPONSE' });
  });
});

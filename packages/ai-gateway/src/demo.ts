import { z } from 'zod';
import { getEnv } from './env';
import { run } from './gateway';

const pingSchema = z.object({
  ok: z.boolean(),
  provider: z.string(),
});

async function main(): Promise<void> {
  if (!getEnv('GEMINI_API_KEY') && !getEnv('GROQ_API_KEY')) {
    console.log('Set GEMINI_API_KEY and/or GROQ_API_KEY to run the live demo.');
    return;
  }

  const res = await run({
    task: 'fast_text',
    prompt: 'Respond with JSON: {"ok": true, "provider": "your-name"}',
    schema: pingSchema,
    skipCache: true,
  });

  console.log('Gateway demo result:', {
    provider: res.provider,
    model: res.model,
    data: res.data,
    latencyMs: res.latencyMs,
    costUsd: res.costUsd,
  });
}

void main();

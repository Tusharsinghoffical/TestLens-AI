import type { AiCacheEntry, GatewayStorageAdapter, InlineImage, Task } from './types';

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function buildCacheKey(input: {
  task: Task;
  systemPrompt?: string;
  prompt: string;
  images?: InlineImage[];
}): Promise<string> {
  const imageFingerprints = await Promise.all(
    (input.images ?? []).map(async (img) => `${img.mimeType}:${await sha256Hex(img.base64Data)}`),
  );

  const payload = JSON.stringify({
    task: input.task,
    systemPrompt: input.systemPrompt ?? '',
    prompt: input.prompt,
    images: imageFingerprints,
  });

  return sha256Hex(payload);
}

export async function lookupCache(
  storage: GatewayStorageAdapter | undefined,
  cacheKey: string,
): Promise<AiCacheEntry | null> {
  if (!storage) {
    return null;
  }
  try {
    const entry = await storage.getCache(cacheKey);
    if (!entry) {
      return null;
    }
    if (Date.parse(entry.expiresAt) <= Date.now()) {
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

export async function writeCache(
  storage: GatewayStorageAdapter | undefined,
  entry: Omit<AiCacheEntry, 'expiresAt'>,
): Promise<void> {
  if (!storage) {
    return;
  }
  try {
    await storage.setCache({
      ...entry,
      expiresAt: new Date(Date.now() + CACHE_TTL_MS).toISOString(),
    });
  } catch {
    // Cache write failures must never break a request.
  }
}

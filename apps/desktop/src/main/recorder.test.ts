import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendSessionChunk,
  appendSessionMarker,
  discardSessionDir,
  findUnfinishedSessions,
  formatChunkFilename,
  initSessionManifest,
  readManifest,
  supportsSystemAudioLoopback,
  updateManifestStatus,
} from './recorder';

describe('supportsSystemAudioLoopback', () => {
  it('supports Windows and macOS 13+ (Darwin 22+), warns on Linux', () => {
    expect(supportsSystemAudioLoopback('win32', '10.0.22621')).toBe(true);
    expect(supportsSystemAudioLoopback('darwin', '22.0.0')).toBe(true);
    expect(supportsSystemAudioLoopback('darwin', '21.6.0')).toBe(false);
    expect(supportsSystemAudioLoopback('linux', '6.8.0')).toBe(false);
  });
});

describe('session chunk & manifest persistence', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.map((d) => fs.rm(d, { recursive: true, force: true })));
    tempDirs.length = 0;
  });

  it('writes ordered chunks and recovers unfinished sessions', async () => {
    const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'testlens-rec-'));
    tempDirs.push(baseDir);

    const sessionId = '11111111-1111-4111-8111-111111111111';
    await initSessionManifest(baseDir, {
      sessionId,
      meetingUrl: 'https://meet.google.com/abc-defg-hij',
      sourceId: 'screen:0:0',
    });

    await appendSessionChunk(baseDir, {
      sessionId,
      index: 0,
      offsetMs: 10_000,
      bytes: new Uint8Array([1, 2, 3, 4]),
    });
    await appendSessionChunk(baseDir, {
      sessionId,
      index: 1,
      offsetMs: 20_000,
      bytes: new Uint8Array([5, 6, 7, 8]),
    });
    await appendSessionMarker(baseDir, sessionId, {
      offsetMs: 15_000,
      kind: 'marker',
      label: 'bug',
    });

    const manifest = await readManifest(baseDir, sessionId);
    expect(manifest?.chunks.map((c) => c.filename)).toEqual([
      formatChunkFilename(0),
      formatChunkFilename(1),
    ]);
    expect(manifest?.markers).toHaveLength(1);

    const unfinished = await findUnfinishedSessions(baseDir);
    expect(unfinished).toHaveLength(1);
    expect(unfinished[0]?.sessionId).toBe(sessionId);

    await updateManifestStatus(baseDir, sessionId, 'done');
    expect(await findUnfinishedSessions(baseDir)).toHaveLength(0);

    await discardSessionDir(baseDir, sessionId);
    expect(await readManifest(baseDir, sessionId)).toBeNull();
  });
});

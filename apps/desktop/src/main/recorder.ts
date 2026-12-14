import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface ManifestChunk {
  index: number;
  filename: string;
  sizeBytes: number;
  offsetMs: number;
}

export interface ManifestMarker {
  offsetMs: number;
  kind: 'screenshot' | 'marker' | 'voice';
  label: string;
  path?: string;
}

export interface SessionManifest {
  sessionId: string;
  meetingUrl: string;
  sourceId: string;
  status: 'recording' | 'stopped' | 'uploading' | 'done';
  startedAt: string;
  endedAt?: string;
  chunks: ManifestChunk[];
  markers: ManifestMarker[];
}

export function supportsSystemAudioLoopback(
  platform: string = process.platform,
  release: string = os.release(),
): boolean {
  if (platform === 'win32') {
    return true;
  }
  if (platform === 'darwin') {
    // macOS 13 Ventura corresponds to Darwin kernel 22+
    const major = Number.parseInt(release.split('.')[0] ?? '0', 10);
    return Number.isFinite(major) && major >= 22;
  }
  return false;
}

export function formatChunkFilename(index: number): string {
  return `${String(index).padStart(6, '0')}.webm`;
}

export function getSessionDir(baseDir: string, sessionId: string): string {
  return path.join(baseDir, 'sessions', sessionId);
}

export function getChunksDir(baseDir: string, sessionId: string): string {
  return path.join(getSessionDir(baseDir, sessionId), 'chunks');
}

export function getManifestPath(baseDir: string, sessionId: string): string {
  return path.join(getSessionDir(baseDir, sessionId), 'manifest.json');
}

async function writeFileFsync(filePath: string, data: Uint8Array | string): Promise<void> {
  const handle = await fs.open(filePath, 'w');
  try {
    if (typeof data === 'string') {
      await handle.writeFile(data, 'utf8');
    } else {
      await handle.writeFile(data);
    }
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function readManifest(
  baseDir: string,
  sessionId: string,
): Promise<SessionManifest | null> {
  try {
    const raw = await fs.readFile(getManifestPath(baseDir, sessionId), 'utf8');
    return JSON.parse(raw) as SessionManifest;
  } catch {
    return null;
  }
}

export async function initSessionManifest(
  baseDir: string,
  input: { sessionId: string; meetingUrl: string; sourceId: string },
): Promise<SessionManifest> {
  const chunksDir = getChunksDir(baseDir, input.sessionId);
  await fs.mkdir(chunksDir, { recursive: true });

  const manifest: SessionManifest = {
    sessionId: input.sessionId,
    meetingUrl: input.meetingUrl,
    sourceId: input.sourceId,
    status: 'recording',
    startedAt: new Date().toISOString(),
    chunks: [],
    markers: [],
  };

  await writeFileFsync(
    getManifestPath(baseDir, input.sessionId),
    JSON.stringify(manifest, null, 2),
  );
  return manifest;
}

export async function appendSessionChunk(
  baseDir: string,
  input: { sessionId: string; index: number; offsetMs: number; bytes: Uint8Array },
): Promise<SessionManifest> {
  const filename = formatChunkFilename(input.index);
  const chunkPath = path.join(getChunksDir(baseDir, input.sessionId), filename);
  await writeFileFsync(chunkPath, input.bytes);

  const manifest = await readManifest(baseDir, input.sessionId);
  if (!manifest) {
    throw new Error(`Manifest missing for session ${input.sessionId}`);
  }

  manifest.chunks.push({
    index: input.index,
    filename,
    sizeBytes: input.bytes.byteLength,
    offsetMs: Math.max(0, Math.round(input.offsetMs)),
  });

  await writeFileFsync(
    getManifestPath(baseDir, input.sessionId),
    JSON.stringify(manifest, null, 2),
  );
  return manifest;
}

export async function appendSessionMarker(
  baseDir: string,
  sessionId: string,
  marker: ManifestMarker,
): Promise<SessionManifest> {
  const manifest = await readManifest(baseDir, sessionId);
  if (!manifest) {
    throw new Error(`Manifest missing for session ${sessionId}`);
  }

  manifest.markers.push(marker);
  await writeFileFsync(getManifestPath(baseDir, sessionId), JSON.stringify(manifest, null, 2));
  return manifest;
}

export async function updateManifestStatus(
  baseDir: string,
  sessionId: string,
  status: SessionManifest['status'],
): Promise<SessionManifest | null> {
  const manifest = await readManifest(baseDir, sessionId);
  if (!manifest) return null;

  manifest.status = status;
  if (status === 'stopped' || status === 'uploading') {
    manifest.endedAt = manifest.endedAt ?? new Date().toISOString();
  }
  await writeFileFsync(getManifestPath(baseDir, sessionId), JSON.stringify(manifest, null, 2));
  return manifest;
}

export async function findUnfinishedSessions(baseDir: string): Promise<SessionManifest[]> {
  const sessionsRoot = path.join(baseDir, 'sessions');
  let entries: string[];
  try {
    entries = await fs.readdir(sessionsRoot);
  } catch {
    return [];
  }

  const unfinished: SessionManifest[] = [];
  for (const dirName of entries) {
    const manifest = await readManifest(baseDir, dirName);
    if (manifest && (manifest.status === 'recording' || manifest.status === 'uploading')) {
      unfinished.push(manifest);
    }
  }
  return unfinished;
}

export async function discardSessionDir(baseDir: string, sessionId: string): Promise<void> {
  await fs.rm(getSessionDir(baseDir, sessionId), { recursive: true, force: true });
}

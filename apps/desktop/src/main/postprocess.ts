import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getChunksDir, getSessionDir } from './recorder';

export interface PostprocessOutput {
  recordingSegments: string[];
  analysisVideoPath: string | null;
  audioChunks: string[];
  keyframes: string[];
}

export interface PostprocessOptions {
  trimSilence?: boolean;
  ffmpegPath?: string;
}

const MIN_FREE_DISK_BYTES = 100 * 1024 * 1024; // 100 MB

export function resolveFfmpegPath(explicit?: string): string {
  if (explicit) return explicit;
  if (process.env['FFMPEG_PATH']) return process.env['FFMPEG_PATH'];
  return 'ffmpeg';
}

export async function assertSufficientDiskSpace(dirPath: string): Promise<void> {
  try {
    const stats = await fs.statfs(dirPath);
    const freeBytes = stats.bavail * stats.bsize;
    if (freeBytes < MIN_FREE_DISK_BYTES) {
      throw new Error(
        `DISK_FULL: Insufficient disk space (${Math.round(freeBytes / 1024 / 1024)} MB free)`,
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('DISK_FULL:')) {
      throw err;
    }
    // Ignore statfs errors on unsupported filesystems
  }
}

export function runLowPriorityFfmpeg(ffmpegPath: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    if (child.pid) {
      try {
        os.setPriority(child.pid, os.constants.priority.PRIORITY_LOW);
      } catch {
        // Ignore if OS denies priority change
      }
    }

    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-300)}`));
      }
    });
  });
}

export async function postprocessSession(
  baseDir: string,
  sessionId: string,
  opts: PostprocessOptions = {},
): Promise<PostprocessOutput> {
  const sessionDir = getSessionDir(baseDir, sessionId);
  const chunksDir = getChunksDir(baseDir, sessionId);
  const outDir = path.join(sessionDir, 'processed');
  await fs.mkdir(outDir, { recursive: true });
  await assertSufficientDiskSpace(sessionDir);

  let chunkFiles: string[];
  try {
    chunkFiles = (await fs.readdir(chunksDir)).filter((f) => f.endsWith('.webm')).sort();
  } catch {
    chunkFiles = [];
  }

  if (chunkFiles.length === 0) {
    return {
      recordingSegments: [],
      analysisVideoPath: null,
      audioChunks: [],
      keyframes: [],
    };
  }

  const concatListPath = path.join(outDir, 'concat.txt');
  await fs.writeFile(
    concatListPath,
    chunkFiles.map((f) => `file '${path.join(chunksDir, f).replace(/'/g, "'\\''")}'`).join('\n'),
    'utf8',
  );

  const ffmpeg = resolveFfmpegPath(opts.ffmpegPath);
  const mergedPattern = path.join(outDir, 'recording-%03d.webm');
  const analysisPath = path.join(outDir, 'analysis.mp4');
  const audioPattern = path.join(outDir, 'audio-%03d.opus');
  const keyframePattern = path.join(outDir, 'keyframe-%04d.jpg');

  // 1. Merge & split original recording under 48MB per segment
  await runLowPriorityFfmpeg(ffmpeg, [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    concatListPath,
    '-c',
    'copy',
    '-f',
    'segment',
    '-fs',
    String(48 * 1024 * 1024),
    '-reset_timestamps',
    '1',
    mergedPattern,
  ]);

  const firstMerged = path.join(outDir, 'recording-000.webm');

  // 2. Analysis copy (1280x720, 5 fps)
  await runLowPriorityFfmpeg(ffmpeg, [
    '-y',
    '-i',
    firstMerged,
    '-vf',
    'scale=1280:720:force_original_aspect_ratio=decrease,fps=5',
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    analysisPath,
  ]);

  // 3. 16 kHz mono Opus audio split into 10-minute (600s) files (< 25MB each)
  const audioFilter = opts.trimSilence
    ? ['-af', 'silenceremove=stop_periods=-1:stop_duration=1.5:stop_threshold=-45dB']
    : [];
  await runLowPriorityFfmpeg(ffmpeg, [
    '-y',
    '-i',
    firstMerged,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    ...audioFilter,
    '-c:a',
    'libopus',
    '-b:a',
    '32k',
    '-f',
    'segment',
    '-segment_time',
    '600',
    audioPattern,
  ]);

  // 4. Keyframes: scene-change detection capped at 1 frame per 3s, max 1280px JPEG q70
  await runLowPriorityFfmpeg(ffmpeg, [
    '-y',
    '-i',
    firstMerged,
    '-vf',
    "select='isnan(prev_selected_t)+gte(t-prev_selected_t,3)*gt(scene,0.2)',scale='min(1280,iw)':-2",
    '-vsync',
    'vfr',
    '-q:v',
    '4',
    keyframePattern,
  ]);

  const produced = await fs.readdir(outDir);
  return {
    recordingSegments: produced
      .filter((f) => f.startsWith('recording-') && f.endsWith('.webm'))
      .sort()
      .map((f) => path.join(outDir, f)),
    analysisVideoPath: produced.includes('analysis.mp4') ? analysisPath : null,
    audioChunks: produced
      .filter((f) => f.startsWith('audio-') && f.endsWith('.opus'))
      .sort()
      .map((f) => path.join(outDir, f)),
    keyframes: produced
      .filter((f) => f.startsWith('keyframe-') && f.endsWith('.jpg'))
      .sort()
      .map((f) => path.join(outDir, f)),
  };
}

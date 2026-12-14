import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { uploadFilesResumable } from './uploader';

describe('uploadFilesResumable integration (50% failure injection)', () => {
  const tempDirs: string[] = [];
  let server: http.Server | null = null;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = null;
    }
    await Promise.all(tempDirs.map((d) => fs.rm(d, { recursive: true, force: true })));
    tempDirs.length = 0;
  });

  it('recovers from an injected 500 error at ~50% upload and completes', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'testlens-tus-'));
    tempDirs.push(dir);

    const filePath = path.join(dir, 'sample.bin');
    const payload = Buffer.alloc(128 * 1024, 0xab); // 128 KB
    await fs.writeFile(filePath, payload);

    const uploads = new Map<string, { length: number; offset: number; chunks: Buffer[] }>();
    let injectedFailure = false;
    let nextId = 1;

    server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');

      if (req.method === 'POST' && url.pathname === '/tus') {
        const len = Number(req.headers['upload-length'] ?? '0');
        const id = String(nextId++);
        uploads.set(id, { length: len, offset: 0, chunks: [] });
        res.statusCode = 201;
        res.setHeader(
          'Location',
          `http://127.0.0.1:${(server!.address() as { port: number }).port}/tus/${id}`,
        );
        res.setHeader('Tus-Resumable', '1.0.0');
        res.end();
        return;
      }

      const id = url.pathname.split('/').pop() ?? '';
      const entry = uploads.get(id);
      if (!entry) {
        res.statusCode = 404;
        res.end();
        return;
      }

      if (req.method === 'HEAD') {
        res.statusCode = 200;
        res.setHeader('Tus-Resumable', '1.0.0');
        res.setHeader('Upload-Offset', String(entry.offset));
        res.setHeader('Upload-Length', String(entry.length));
        res.end();
        return;
      }

      if (req.method === 'PATCH') {
        const bodyParts: Buffer[] = [];
        req.on('data', (chunk: Buffer) => bodyParts.push(chunk));
        req.on('end', () => {
          // Inject 500 failure once when >= 50% of chunks are received
          if (!injectedFailure && entry.offset >= entry.length / 2) {
            injectedFailure = true;
            res.statusCode = 500;
            res.end('Injected 50% failure');
            return;
          }

          const buf = Buffer.concat(bodyParts);
          entry.chunks.push(buf);
          entry.offset += buf.byteLength;
          res.statusCode = 204;
          res.setHeader('Tus-Resumable', '1.0.0');
          res.setHeader('Upload-Offset', String(entry.offset));
          res.end();
        });
        return;
      }

      res.statusCode = 405;
      res.end();
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    const succeeded: string[] = [];
    const progressEvents: number[] = [];

    await uploadFilesResumable(
      [
        {
          localPath: filePath,
          bucket: 'recordings',
          storagePath: 'org/sess/recording/sample.bin',
          kind: 'recording',
          mimeType: 'application/octet-stream',
          offsetMs: 0,
        },
      ],
      {
        endpoint: `http://127.0.0.1:${port}/tus`,
        chunkSize: 32 * 1024, // 4 chunks -> triggers failure around 50%
        retryDelays: [10, 20, 40],
        getToken: async () => 'test-token',
        refreshToken: async () => 'test-token-refreshed',
        onProgress: (pct) => progressEvents.push(pct),
        onFileSuccess: async (item) => {
          succeeded.push(item.storagePath);
        },
      },
    );

    expect(injectedFailure).toBe(true);
    expect(succeeded).toEqual(['org/sess/recording/sample.bin']);
    expect(progressEvents[progressEvents.length - 1]).toBe(100);
    const stored = uploads.get('1');
    expect(stored?.offset).toBe(payload.byteLength);
  });
});

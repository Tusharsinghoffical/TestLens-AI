import fs from 'node:fs/promises';
import * as tus from 'tus-js-client';
import { UPLOAD_LIMITS, type AssetKind } from '@testlens/shared';

export interface UploadItem {
  localPath: string;
  bucket: 'recordings' | 'screenshots' | 'reports';
  storagePath: string;
  kind: AssetKind;
  mimeType: string;
  offsetMs: number;
  label?: string;
}

export interface UploadBatchOptions {
  endpoint: string;
  getToken: () => Promise<string>;
  refreshToken: () => Promise<string | null>;
  concurrency?: number;
  chunkSize?: number;
  retryDelays?: number[];
  onProgress?: (totalPct: number, fileProgress: Record<string, number>) => void;
  onFileSuccess?: (item: UploadItem, sizeBytes: number) => Promise<void>;
}

async function uploadSingleItem(
  item: UploadItem,
  opts: UploadBatchOptions,
  fileSizes: Map<string, number>,
  fileLoaded: Map<string, number>,
  totalBytes: number,
): Promise<void> {
  const bytes = await fs.readFile(item.localPath);
  fileSizes.set(item.storagePath, bytes.byteLength);

  let token = await opts.getToken();

  await new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(bytes, {
      endpoint: opts.endpoint,
      chunkSize: opts.chunkSize ?? UPLOAD_LIMITS.TUS_CHUNK_SIZE_BYTES,
      retryDelays: opts.retryDelays ?? [0, 1000, 3000, 5000, 10000],
      metadata: {
        bucketName: item.bucket,
        objectName: item.storagePath,
        contentType: item.mimeType,
      },
      headers: {
        authorization: `Bearer ${token}`,
      },
      onShouldRetry(err, _retryAttempt, options) {
        const status =
          'originalResponse' in err && err.originalResponse ? err.originalResponse.getStatus() : 0;
        if (status === 401 || status === 403) {
          void opts.refreshToken().then((nextToken) => {
            if (nextToken) {
              token = nextToken;
              if (options.headers) {
                options.headers['authorization'] = `Bearer ${nextToken}`;
              }
            }
          });
          return true;
        }
        return true;
      },
      onProgress(bytesUploaded) {
        fileLoaded.set(item.storagePath, bytesUploaded);
        if (opts.onProgress && totalBytes > 0) {
          let sumLoaded = 0;
          const perFile: Record<string, number> = {};
          for (const [key, loaded] of fileLoaded.entries()) {
            sumLoaded += loaded;
            const sz = fileSizes.get(key) ?? 1;
            perFile[key] = Math.min(100, Math.round((loaded / sz) * 100));
          }
          opts.onProgress(Math.min(100, Math.round((sumLoaded / totalBytes) * 100)), perFile);
        }
      },
      onError(err) {
        reject(err);
      },
      onSuccess() {
        fileLoaded.set(item.storagePath, bytes.byteLength);
        resolve();
      },
    });

    upload.start();
  });

  if (opts.onFileSuccess) {
    await opts.onFileSuccess(item, bytes.byteLength);
  }
}

export async function uploadFilesResumable(
  items: UploadItem[],
  opts: UploadBatchOptions,
): Promise<void> {
  if (items.length === 0) return;

  const stats = await Promise.all(items.map((i) => fs.stat(i.localPath)));
  const totalBytes = stats.reduce((acc, s) => acc + s.size, 0);
  const fileSizes = new Map<string, number>();
  const fileLoaded = new Map<string, number>();

  items.forEach((item, idx) => {
    fileSizes.set(item.storagePath, stats[idx]?.size ?? 0);
    fileLoaded.set(item.storagePath, 0);
  });

  const concurrency = Math.max(1, opts.concurrency ?? 3);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx];
      if (!item) return;
      await uploadSingleItem(item, opts, fileSizes, fileLoaded, totalBytes);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
}

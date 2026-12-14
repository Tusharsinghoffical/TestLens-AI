import { app } from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getWebUrl } from './auth';

export interface TelemetryErrorPayload {
  source: 'desktop';
  message: string;
  stack?: string;
  sessionId?: string;
  appVersion: string;
  os: string;
}

let telemetryEnabled = true;

function queuePath(): string {
  return path.join(app.getPath('userData'), 'telemetry-queue.json');
}

export function isTelemetryEnabled(): boolean {
  return telemetryEnabled;
}

export function setTelemetryEnabled(enabled: boolean): void {
  telemetryEnabled = enabled;
}

function sanitizeTelemetryText(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/(https?:\/\/[^\s?#]+)\?[^\s#]*/gi, '$1?[REDACTED]');
}

async function readQueue(): Promise<TelemetryErrorPayload[]> {
  try {
    const raw = await fs.readFile(queuePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TelemetryErrorPayload[]) : [];
  } catch {
    return [];
  }
}

async function writeQueue(items: TelemetryErrorPayload[]): Promise<void> {
  await fs.writeFile(queuePath(), JSON.stringify(items.slice(-50)), 'utf8').catch(() => undefined);
}

async function postTelemetry(payload: TelemetryErrorPayload): Promise<boolean> {
  try {
    const res = await fetch(`${getWebUrl()}/api/telemetry/error`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function flushTelemetryQueue(): Promise<void> {
  if (!telemetryEnabled) return;
  const items = await readQueue();
  if (items.length === 0) return;

  const remaining: TelemetryErrorPayload[] = [];
  for (const item of items) {
    const ok = await postTelemetry(item);
    if (!ok) remaining.push(item);
  }
  await writeQueue(remaining);
}

export async function reportDesktopError(input: {
  message: string;
  stack?: string;
  sessionId?: string | null;
}): Promise<void> {
  if (!telemetryEnabled) return;

  const payload: TelemetryErrorPayload = {
    source: 'desktop',
    message: sanitizeTelemetryText(input.message).slice(0, 1000),
    stack: input.stack ? sanitizeTelemetryText(input.stack).slice(0, 4000) : undefined,
    sessionId: input.sessionId ?? undefined,
    appVersion: app.getVersion(),
    os: `${process.platform} ${os.release()}`,
  };

  const sent = await postTelemetry(payload);
  if (!sent) {
    const queue = await readQueue();
    queue.push(payload);
    await writeQueue(queue);
  } else {
    void flushTelemetryQueue();
  }
}

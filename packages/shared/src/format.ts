import { AppError } from './errors';

export function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '00:00:00';
  }

  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0'),
  ].join(':');
}

export function parseHmsToMs(value: string): number {
  const trimmed = value.trim();
  const match = /^(?:(\d{1,3}):)?([0-5]?\d):([0-5]?\d)$/.exec(trimmed);
  if (!match) {
    throw new AppError('VALIDATION_ERROR', `Invalid timestamp format: "${value}"`);
  }

  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);

  return (hours * 3600 + minutes * 60 + seconds) * 1000;
}

export type VoiceCommand =
  | 'screenshot'
  | 'capture_area'
  | 'mark_bug'
  | 'pause'
  | 'resume'
  | 'mute'
  | 'unmute'
  | 'stop_session'
  | 'confirm';

export const VOICE_GRAMMAR_WORDS = [
  'lens',
  'screenshot',
  'capture',
  'area',
  'region',
  'mark',
  'bug',
  'pause',
  'resume',
  'mute',
  'unmute',
  'stop',
  'session',
  'confirm',
  '[unk]',
] as const;

export const VOICE_COOLDOWN_MS = 2_000;

export interface ParseVoiceOptions {
  lastCommandAtMs: number;
  nowMs: number;
  awaitingStopConfirm?: boolean;
  cooldownMs?: number;
}

const COMMAND_PATTERNS: Array<[VoiceCommand, RegExp]> = [
  ['capture_area', /\b(?:capture\s+area|area\s+capture|select\s+area|capture\s+region)\b/i],
  ['screenshot', /\b(?:take\s+a?\s*screenshot|screenshot|capture\s+screen)\b/i],
  ['mark_bug', /\b(?:mark\s+a?\s*bug|flag\s+a?\s*bug|report\s+a?\s*bug|mark\s+issue)\b/i],
  ['stop_session', /\b(?:stop\s+session|end\s+session|stop\s+recording)\b/i],
  ['unmute', /\b(?:unmute|un-mute)(?:\s+mic(?:rophone)?)?\b/i],
  ['mute', /\b(?:mute)(?:\s+mic(?:rophone)?)?\b/i],
  ['pause', /\b(?:pause)(?:\s+recording|\s+session)?\b/i],
  ['resume', /\b(?:resume|continue)(?:\s+recording|\s+session)?\b/i],
];

export function parseVoiceCommand(
  transcript: string,
  opts: ParseVoiceOptions,
): VoiceCommand | null {
  const normalized = transcript.trim().toLowerCase();
  if (!normalized) {
    return null;
  }

  // Spoken "confirm" is allowed when awaiting stop_session confirmation
  if (opts.awaitingStopConfirm && /\bconfirm\b/i.test(normalized)) {
    return 'confirm';
  }

  // Require wake phrase "lens" to prevent false positives in meeting speech
  const wakeMatch = /\blens\b/i.exec(normalized);
  if (!wakeMatch) {
    return null;
  }

  const afterWake = normalized.slice(wakeMatch.index + wakeMatch[0].length).trim();
  if (!afterWake) {
    return null;
  }

  const cooldown = opts.cooldownMs ?? VOICE_COOLDOWN_MS;
  if (opts.nowMs - opts.lastCommandAtMs < cooldown) {
    return null;
  }

  for (const [command, regex] of COMMAND_PATTERNS) {
    if (regex.test(afterWake)) {
      return command;
    }
  }

  return null;
}

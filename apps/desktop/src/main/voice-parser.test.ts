import { describe, expect, it } from 'vitest';
import { parseVoiceCommand } from './voice-parser';

describe('parseVoiceCommand', () => {
  const baseOpts = { lastCommandAtMs: 0, nowMs: 5_000, awaitingStopConfirm: false };

  it('parses all supported commands with the wake phrase "lens"', () => {
    expect(parseVoiceCommand('lens screenshot', baseOpts)).toBe('screenshot');
    expect(parseVoiceCommand('hey lens take a screenshot', baseOpts)).toBe('screenshot');
    expect(parseVoiceCommand('lens capture area', baseOpts)).toBe('capture_area');
    expect(parseVoiceCommand('lens area capture', baseOpts)).toBe('capture_area');
    expect(parseVoiceCommand('lens mark bug', baseOpts)).toBe('mark_bug');
    expect(parseVoiceCommand('lens flag a bug', baseOpts)).toBe('mark_bug');
    expect(parseVoiceCommand('lens pause', baseOpts)).toBe('pause');
    expect(parseVoiceCommand('lens pause recording', baseOpts)).toBe('pause');
    expect(parseVoiceCommand('lens resume', baseOpts)).toBe('resume');
    expect(parseVoiceCommand('lens mute', baseOpts)).toBe('mute');
    expect(parseVoiceCommand('lens unmute mic', baseOpts)).toBe('unmute');
    expect(parseVoiceCommand('lens stop session', baseOpts)).toBe('stop_session');
  });

  it('rejects false positives without the wake phrase "lens"', () => {
    expect(parseVoiceCommand("let's pause the discussion", baseOpts)).toBeNull();
    expect(parseVoiceCommand('can someone take a screenshot of that?', baseOpts)).toBeNull();
    expect(parseVoiceCommand('please mute your microphone', baseOpts)).toBeNull();
    expect(parseVoiceCommand('we should stop the session soon', baseOpts)).toBeNull();
    expect(parseVoiceCommand('lens', baseOpts)).toBeNull();
  });

  it('enforces 2-second cooldown between commands', () => {
    expect(
      parseVoiceCommand('lens screenshot', {
        lastCommandAtMs: 4_000,
        nowMs: 5_500,
      }),
    ).toBeNull();

    expect(
      parseVoiceCommand('lens screenshot', {
        lastCommandAtMs: 4_000,
        nowMs: 6_000,
      }),
    ).toBe('screenshot');
  });

  it('handles spoken confirm when awaiting stop confirmation', () => {
    expect(
      parseVoiceCommand('confirm', {
        lastCommandAtMs: 4_500,
        nowMs: 5_000,
        awaitingStopConfirm: true,
      }),
    ).toBe('confirm');

    expect(
      parseVoiceCommand('confirm', {
        lastCommandAtMs: 0,
        nowMs: 5_000,
        awaitingStopConfirm: false,
      }),
    ).toBeNull();
  });
});

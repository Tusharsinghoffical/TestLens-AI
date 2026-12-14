import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString('utf8'),
  },
  shell: {
    openExternal: vi.fn(),
  },
}));

import { handleAuthCallback } from './auth';
import { isAllowedExternalUrl, verifyUpdateSignature } from './security';

describe('Desktop security regressions', () => {
  const origNodeEnv = process.env['NODE_ENV'];

  afterEach(() => {
    process.env['NODE_ENV'] = origNodeEnv;
  });

  it('handleAuthCallback rejects missing PKCE verifier outside test mode', async () => {
    process.env['NODE_ENV'] = 'production';
    await expect(handleAuthCallback('forged-code')).rejects.toThrow(/PKCE/i);
  });

  it('isAllowedExternalUrl allows https and localhost dev http, blocks dangerous schemes', () => {
    expect(isAllowedExternalUrl('https://meet.google.com/abc-defg-hij')).toBe(true);
    expect(isAllowedExternalUrl('http://localhost:3000/login')).toBe(true);
    expect(isAllowedExternalUrl('http://127.0.0.1:3000/login')).toBe(true);
    expect(isAllowedExternalUrl('http://evil.example.com/phish')).toBe(false);
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
  });

  it('verifyUpdateSignature validates Ed25519 signatures and rejects tampered payloads', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const payload = Buffer.from('testlens-desktop-v0.1.0.AppImage');
    const sig = crypto.sign(null, payload, privateKey).toString('base64');

    expect(verifyUpdateSignature(payload, sig, pubPem)).toBe(true);
    expect(verifyUpdateSignature(Buffer.from('tampered'), sig, pubPem)).toBe(false);
    expect(verifyUpdateSignature(payload, '', pubPem)).toBe(false);
  });
});

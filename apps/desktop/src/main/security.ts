import { shell } from 'electron';
import crypto from 'node:crypto';

const DEV_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

export function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return true;
    }
    if (parsed.protocol === 'http:' && DEV_LOCAL_HOSTS.has(parsed.hostname)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function openSafeExternalUrl(rawUrl: string): Promise<void> {
  if (!isAllowedExternalUrl(rawUrl)) {
    throw new Error(`Blocked unsafe external URL: ${rawUrl}`);
  }
  await shell.openExternal(rawUrl);
}

/**
 * Verifies an Ed25519 or RSA-SHA256 detached signature over a desktop
 * auto-update artifact before installation.
 */
export function verifyUpdateSignature(
  payload: Uint8Array,
  signatureBase64: string,
  publicKeyPem: string,
): boolean {
  if (!signatureBase64 || !publicKeyPem) {
    return false;
  }
  try {
    const signature = Buffer.from(signatureBase64, 'base64');
    return (
      crypto.verify(null, payload, publicKeyPem, signature) ||
      crypto.verify('sha256', payload, publicKeyPem, signature)
    );
  } catch {
    return false;
  }
}

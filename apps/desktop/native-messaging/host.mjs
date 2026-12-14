#!/usr/bin/env node
/**
 * Chrome Native Messaging bridge for TestLens AI Desktop.
 * Reads 4-byte little-endian length-prefixed JSON messages from stdin
 * and writes responses in the same framing format to stdout.
 */
import http from 'node:http';

const DESKTOP_BRIDGE_PORT = Number(process.env['TESTLENS_BRIDGE_PORT'] || 47921);

function writeMessage(msg) {
  const json = Buffer.from(JSON.stringify(msg), 'utf8');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(json.length, 0);
  process.stdout.write(Buffer.concat([header, json]));
}

function forwardToDesktop(payload) {
  return new Promise((resolve) => {
    const data = JSON.stringify(payload);
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: DESKTOP_BRIDGE_PORT,
        path: '/native-message',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(data),
        },
        timeout: 1500,
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            resolve({ ok: true, desktopConnected: true, response: JSON.parse(body || '{}') });
          } catch {
            resolve({ ok: true, desktopConnected: true });
          }
        });
      },
    );
    req.on('error', () => {
      resolve({ ok: false, desktopConnected: false, error: 'Desktop app not running' });
    });
    req.write(data);
    req.end();
  });
}

let buffer = Buffer.alloc(0);

process.stdin.on('data', async (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= 4) {
    const msgLen = buffer.readUInt32LE(0);
    if (buffer.length < 4 + msgLen) break;

    const raw = buffer.subarray(4, 4 + msgLen).toString('utf8');
    buffer = buffer.subarray(4 + msgLen);

    try {
      const msg = JSON.parse(raw);
      const reply = await forwardToDesktop(msg);
      writeMessage(reply);
    } catch {
      writeMessage({ ok: false, desktopConnected: false, error: 'Invalid JSON message' });
    }
  }
});

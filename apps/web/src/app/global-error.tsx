'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    void fetch('/api/telemetry/error', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        source: 'web',
        message: error.message || 'Unhandled global error',
        stack: error.stack,
      }),
    }).catch(() => undefined);
  }, [error]);

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center font-sans">
        <h2 className="text-xl font-semibold">Application Error</h2>
        <p className="text-sm text-neutral-600">Something went wrong at the root level.</p>
        <button
          type="button"
          onClick={reset}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white"
        >
          Reload
        </button>
      </body>
    </html>
  );
}

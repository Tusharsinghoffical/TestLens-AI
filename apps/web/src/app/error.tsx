'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';

export default function AppError({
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
        message: error.message || 'Unhandled client error',
        stack: error.stack,
      }),
    }).catch(() => undefined);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <h2 className="text-xl font-semibold text-text">Something went wrong</h2>
      <p className="max-w-md text-sm text-muted">
        An unexpected error occurred. Our team has been notified.
      </p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}

import { Suspense } from 'react';
import { SessionsListView } from '@/components/domain/SessionsListView';
import { StartSessionDialog } from '@/components/domain/StartSessionDialog';
import { Skeleton } from '@/components/ui/skeleton';

export default function SessionsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Sessions</h1>
          <p className="text-sm text-muted">Browse, search, and filter recorded QA sessions.</p>
        </div>
        <StartSessionDialog />
      </div>

      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <SessionsListView />
      </Suspense>
    </div>
  );
}

'use client';

import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Search, Video } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { formatMs, type ApiResponse, type SessionRow } from '@testlens/shared';
import { DataTable } from '@/components/domain/DataTable';
import { EmptyState } from '@/components/domain/EmptyState';
import { StatusBadge } from '@/components/domain/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface SessionsPageData {
  items: SessionRow[];
  nextCursor: string | null;
  total: number;
}

const COLUMNS: ColumnDef<SessionRow, unknown>[] = [
  {
    accessorKey: 'title',
    header: 'Title',
    cell: ({ row }) => <span className="font-medium">{row.original.title}</span>,
  },
  {
    accessorKey: 'platform',
    header: 'Platform',
    cell: ({ row }) => (
      <span className="capitalize text-muted">{row.original.platform.replace(/_/g, ' ')}</span>
    ),
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: 'duration_sec',
    header: 'Duration',
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted">
        {row.original.duration_sec !== null ? formatMs(row.original.duration_sec * 1000) : '—'}
      </span>
    ),
  },
  {
    accessorKey: 'created_at',
    header: 'Created',
    cell: ({ row }) => (
      <span className="text-xs text-muted">
        {new Date(row.original.created_at).toLocaleString()}
      </span>
    ),
  },
];

export function SessionsListView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlQ = searchParams.get('q') ?? '';
  const urlStatus = searchParams.get('status') ?? 'all';
  const urlCursor = searchParams.get('cursor') ?? '';

  const [searchInput, setSearchInput] = useState(urlQ);
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);

  useEffect(() => {
    setSearchInput(urlQ);
  }, [urlQ]);

  // 300ms debounce for search synced to URL
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput === urlQ) return;
      const next = new URLSearchParams(searchParams.toString());
      if (searchInput.trim()) {
        next.set('q', searchInput.trim());
      } else {
        next.delete('q');
      }
      next.delete('cursor');
      setCursorHistory([]);
      router.replace(`${pathname}?${next.toString()}`);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, urlQ, searchParams, pathname, router]);

  function handleStatusChange(val: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (val === 'all') {
      next.delete('status');
    } else {
      next.set('status', val);
    }
    next.delete('cursor');
    setCursorHistory([]);
    router.replace(`${pathname}?${next.toString()}`);
  }

  function handleNextPage(nextCursor: string) {
    const next = new URLSearchParams(searchParams.toString());
    setCursorHistory((prev) => [...prev, urlCursor]);
    next.set('cursor', nextCursor);
    router.replace(`${pathname}?${next.toString()}`);
  }

  function handlePrevPage() {
    const next = new URLSearchParams(searchParams.toString());
    const prevCursor = cursorHistory[cursorHistory.length - 1] ?? '';
    setCursorHistory((prev) => prev.slice(0, -1));
    if (prevCursor) {
      next.set('cursor', prevCursor);
    } else {
      next.delete('cursor');
    }
    router.replace(`${pathname}?${next.toString()}`);
  }

  const { data, isLoading } = useQuery({
    queryKey: ['sessions', { q: urlQ, status: urlStatus, cursor: urlCursor }],
    staleTime: 30_000,
    queryFn: async () => {
      const qs = new URLSearchParams({ pageSize: '20' });
      if (urlQ) qs.set('q', urlQ);
      if (urlStatus !== 'all') qs.set('status', urlStatus);
      if (urlCursor) qs.set('cursor', urlCursor);

      const res = await fetch(`/api/sessions?${qs.toString()}`);
      const json = (await res.json()) as ApiResponse<SessionsPageData>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted"
            aria-hidden="true"
          />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search sessions by title..."
            aria-label="Search sessions"
            className="pl-9"
          />
        </div>

        <Select value={urlStatus} onValueChange={handleStatusChange}>
          <SelectTrigger className="w-full sm:w-48" aria-label="Filter by status">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="created">Created</SelectItem>
            <SelectItem value="recording">Recording</SelectItem>
            <SelectItem value="uploading">Uploading</SelectItem>
            <SelectItem value="processing">Processing</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <DataTable
        columns={COLUMNS}
        data={data?.items ?? []}
        isLoading={isLoading}
        pageSize={20}
        onRowClick={(row) => router.push(`/sessions/${row.id}`)}
        emptyState={
          <EmptyState
            icon={<Video className="h-8 w-8" />}
            title="No matching sessions"
            description="Adjust your search or status filter, or start a new session."
          />
        }
      />

      <div className="flex items-center justify-between text-xs text-muted">
        <span>{data?.total ?? 0} total sessions</span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!urlCursor && cursorHistory.length === 0}
            onClick={handlePrevPage}
          >
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data?.nextCursor}
            onClick={() => data?.nextCursor && handleNextPage(data.nextCursor)}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}

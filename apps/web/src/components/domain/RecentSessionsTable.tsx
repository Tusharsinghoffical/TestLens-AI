'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Video } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { formatMs, type SessionRow } from '@testlens/shared';
import { DataTable } from '@/components/domain/DataTable';
import { EmptyState } from '@/components/domain/EmptyState';
import { StatusBadge } from '@/components/domain/StatusBadge';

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
        {new Date(row.original.created_at).toLocaleDateString()}
      </span>
    ),
  },
];

export function RecentSessionsTable({ sessions }: { sessions: SessionRow[] }) {
  const router = useRouter();

  return (
    <DataTable
      columns={COLUMNS}
      data={sessions}
      pageSize={5}
      onRowClick={(row) => router.push(`/sessions/${row.id}`)}
      emptyState={
        <EmptyState
          icon={<Video className="h-8 w-8" />}
          title="No sessions yet"
          description="Start a QA capture session to record a meeting and generate an AI bug report."
        />
      }
    />
  );
}

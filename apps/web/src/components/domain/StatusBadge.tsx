import { cn } from '@/lib/utils';

const STATUS_STYLE: Record<string, string> = {
  created: 'border-border bg-bg text-muted',
  recording: 'border-red-600/30 bg-red-600/10 text-red-700 dark:text-red-300',
  uploading: 'border-sky-600/30 bg-sky-600/10 text-sky-800 dark:text-sky-300',
  processing: 'border-amber-600/30 bg-amber-600/10 text-amber-800 dark:text-amber-300',
  running: 'border-amber-600/30 bg-amber-600/10 text-amber-800 dark:text-amber-300',
  completed: 'border-emerald-600/30 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300',
  done: 'border-emerald-600/30 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300',
  confirmed: 'border-emerald-600/30 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300',
  fixed: 'border-brand/30 bg-brand/10 text-brand',
  failed: 'border-red-600/30 bg-red-600/10 text-red-700 dark:text-red-300',
  dismissed: 'border-border bg-bg text-muted',
  open: 'border-amber-600/30 bg-amber-600/10 text-amber-800 dark:text-amber-300',
  pending: 'border-border bg-bg text-muted',
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const classes = STATUS_STYLE[status.toLowerCase()] ?? 'border-border bg-bg text-text';
  const label = status.replace(/_/g, ' ');

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize',
        classes,
        className,
      )}
    >
      {label}
    </span>
  );
}

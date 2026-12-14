import { AlertCircle, AlertTriangle, Flame, Info, ShieldAlert } from 'lucide-react';
import type { Severity } from '@testlens/shared';
import { cn } from '@/lib/utils';

const SEVERITY_META: Record<Severity, { label: string; icon: typeof Flame; classes: string }> = {
  critical: {
    label: 'Critical',
    icon: Flame,
    classes: 'border-red-600/30 bg-red-600/10 text-red-700 dark:text-red-300',
  },
  high: {
    label: 'High',
    icon: ShieldAlert,
    classes: 'border-orange-600/30 bg-orange-600/10 text-orange-800 dark:text-orange-300',
  },
  medium: {
    label: 'Medium',
    icon: AlertTriangle,
    classes: 'border-amber-600/30 bg-amber-600/10 text-amber-800 dark:text-amber-300',
  },
  low: {
    label: 'Low',
    icon: AlertCircle,
    classes: 'border-sky-600/30 bg-sky-600/10 text-sky-800 dark:text-sky-300',
  },
  info: {
    label: 'Info',
    icon: Info,
    classes: 'border-border bg-bg text-text',
  },
};

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  const meta = SEVERITY_META[severity];
  const Icon = meta.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        meta.classes,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

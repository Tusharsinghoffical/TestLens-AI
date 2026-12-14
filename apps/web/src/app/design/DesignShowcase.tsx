'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { Inbox, Video } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/domain/DataTable';
import { EmptyState } from '@/components/domain/EmptyState';
import { SeverityBadge } from '@/components/domain/SeverityBadge';
import { StatCard } from '@/components/domain/StatCard';
import { StatusBadge } from '@/components/domain/StatusBadge';
import { ThemeToggle } from '@/components/domain/ThemeToggle';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

interface DemoRow {
  id: string;
  title: string;
  status: string;
}

const DEMO_COLUMNS: ColumnDef<DemoRow, unknown>[] = [
  { accessorKey: 'title', header: 'Session' },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

const DEMO_ROWS: DemoRow[] = [
  { id: '1', title: 'Checkout Flow QA', status: 'completed' },
  { id: '2', title: 'OAuth Login Regression', status: 'processing' },
];

export function DesignShowcase() {
  const [checked, setChecked] = useState(true);
  const [switched, setSwitched] = useState(false);

  return (
    <TooltipProvider>
      <main className="mx-auto max-w-5xl space-y-8 p-8">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div>
            <h1 className="text-2xl font-semibold">TestLens AI Design System</h1>
            <p className="text-sm text-muted">
              Dev-only showcase of tokens, primitives, and domain components.
            </p>
          </div>
          <ThemeToggle />
        </div>

        <section aria-labelledby="badges-heading" className="space-y-3">
          <h2 id="badges-heading" className="text-lg font-semibold">
            Severity &amp; Status Badges
          </h2>
          <div className="flex flex-wrap gap-2">
            <SeverityBadge severity="critical" />
            <SeverityBadge severity="high" />
            <SeverityBadge severity="medium" />
            <SeverityBadge severity="low" />
            <SeverityBadge severity="info" />
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusBadge status="created" />
            <StatusBadge status="recording" />
            <StatusBadge status="uploading" />
            <StatusBadge status="processing" />
            <StatusBadge status="completed" />
            <StatusBadge status="failed" />
            <Badge>Default Badge</Badge>
          </div>
        </section>

        <section aria-labelledby="stats-heading" className="space-y-3">
          <h2 id="stats-heading" className="text-lg font-semibold">
            Stat Cards &amp; Progress
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              title="Sessions"
              value={24}
              hint="Last 30 days"
              icon={<Video className="h-4 w-4" />}
            />
            <StatCard title="Open Issues" value={7} hint="3 critical" />
            <StatCard title="Hours Recorded" value="12.4h" />
          </div>
          <Progress value={64} aria-label="Analysis progress" />
        </section>

        <section aria-labelledby="forms-heading" className="space-y-4">
          <h2 id="forms-heading" className="text-lg font-semibold">
            Buttons &amp; Form Primitives
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">Destructive</Button>
            <Button onClick={() => toast.success('Report ready for review')}>Show Toast</Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input placeholder="Session title..." aria-label="Session title" />
            <Select defaultValue="standard">
              <SelectTrigger aria-label="Analysis mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="quick">Quick</SelectItem>
                <SelectItem value="standard">Standard</SelectItem>
                <SelectItem value="deep">Deep</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Textarea placeholder="Notes..." aria-label="Notes" />

          <div className="flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={checked} onCheckedChange={(v) => setChecked(v === true)} />
              <span>Consent confirmed</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={switched} onCheckedChange={setSwitched} />
              <span>Telemetry enabled</span>
            </label>
            <Avatar>
              <AvatarFallback>QA</AvatarFallback>
            </Avatar>
          </div>
        </section>

        <section aria-labelledby="overlays-heading" className="space-y-3">
          <h2 id="overlays-heading" className="text-lg font-semibold">
            Overlays, Tabs &amp; Skeletons
          </h2>
          <div className="flex flex-wrap gap-3">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">Open Dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Dialog Title</DialogTitle>
                  <DialogDescription>Accessible Radix Dialog primitive.</DialogDescription>
                </DialogHeader>
              </DialogContent>
            </Dialog>

            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline">Open Sheet</Button>
              </SheetTrigger>
              <SheetContent side="right">
                <p className="text-sm">Mobile / drawer sheet content.</p>
              </SheetContent>
            </Sheet>

            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline">Open Popover</Button>
              </PopoverTrigger>
              <PopoverContent>Popover content</PopoverContent>
            </Popover>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline">Hover Tooltip</Button>
              </TooltipTrigger>
              <TooltipContent>Keyboard &amp; hover tooltip</TooltipContent>
            </Tooltip>
          </div>

          <Tabs defaultValue="tab1">
            <TabsList>
              <TabsTrigger value="tab1">Report</TabsTrigger>
              <TabsTrigger value="tab2">Issues</TabsTrigger>
            </TabsList>
            <TabsContent value="tab1">
              <Card>
                <CardHeader>
                  <CardTitle>Report Summary</CardTitle>
                  <CardDescription>Tabbed content container</CardDescription>
                </CardHeader>
                <CardContent>
                  <Skeleton className="h-6 w-2/3" />
                </CardContent>
              </Card>
            </TabsContent>
            <TabsContent value="tab2">
              <EmptyState
                icon={<Inbox className="h-8 w-8" />}
                title="No issues found"
                description="All checks passed for this session."
              />
            </TabsContent>
          </Tabs>
        </section>

        <section aria-labelledby="table-heading" className="space-y-3">
          <h2 id="table-heading" className="text-lg font-semibold">
            DataTable
          </h2>
          <DataTable columns={DEMO_COLUMNS} data={DEMO_ROWS} />
        </section>
      </main>
    </TooltipProvider>
  );
}

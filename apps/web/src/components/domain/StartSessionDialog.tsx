'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, ExternalLink, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import {
  createSessionSchema,
  type ApiResponse,
  type CreateSessionInput,
  type ProjectRow,
  type SessionRow,
} from '@testlens/shared';
import { Button } from '@/components/ui/button';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

async function fetchProjects(): Promise<ProjectRow[]> {
  const res = await fetch('/api/projects');
  const json = (await res.json()) as ApiResponse<ProjectRow[]>;
  if (!json.ok) throw new Error(json.error.message);
  return json.data;
}

export function StartSessionDialog() {
  const [open, setOpen] = useState(false);
  const [createdSessionId, setCreatedSessionId] = useState<string | null>(null);
  const [protocolFallback, setProtocolFallback] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queryClient = useQueryClient();

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
    staleTime: 30_000,
    enabled: open,
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateSessionInput>({
    resolver: zodResolver(createSessionSchema),
    defaultValues: {
      title: '',
      meetingUrl: '',
      projectId: undefined,
      consentConfirmed: undefined as unknown as true,
    },
  });

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const createMutation = useMutation({
    mutationFn: async (values: CreateSessionInput) => {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(values),
      });
      const json = (await res.json()) as ApiResponse<SessionRow>;
      if (!json.ok) {
        throw new Error(json.error.message);
      }
      return json.data;
    },
    onSuccess: (session) => {
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast.success('Session created');
      setCreatedSessionId(session.id);
      setProtocolFallback(false);

      const protocolUrl = `testlens://start?session=${encodeURIComponent(session.id)}`;
      window.location.assign(protocolUrl);

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        if (document.visibilityState === 'visible') {
          setProtocolFallback(true);
        }
      }, 2000);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create session');
    },
  });

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setCreatedSessionId(null);
      setProtocolFallback(false);
      reset();
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Start Session</span>
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start QA Capture Session</DialogTitle>
          <DialogDescription>
            Create a session and launch the TestLens desktop recorder.
          </DialogDescription>
        </DialogHeader>

        {createdSessionId ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-text">
              Opening TestLens desktop app for session{' '}
              <code className="rounded bg-bg px-1.5 py-0.5 font-mono text-xs">
                {createdSessionId}
              </code>
              ...
            </p>

            {protocolFallback ? (
              <div
                role="status"
                className="space-y-3 rounded-lg border border-border bg-bg p-4 text-sm"
              >
                <p className="font-medium text-text">Desktop app not detected?</p>
                <p className="text-muted">
                  Install or open the TestLens desktop capture client to record this meeting.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm">
                    <Link href="/settings#download">
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>Download desktop app</span>
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/sessions/${createdSessionId}`}>
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      <span>View session</span>
                    </Link>
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <form
            onSubmit={handleSubmit((values) => createMutation.mutate(values))}
            noValidate
            className="mt-4 space-y-4"
          >
            <div>
              <label htmlFor="session-title" className="block text-sm font-medium text-text">
                Session Title
              </label>
              <Input
                id="session-title"
                placeholder="Checkout payment regression test"
                aria-invalid={Boolean(errors.title)}
                className="mt-1"
                {...register('title')}
              />
              {errors.title ? (
                <p role="alert" className="mt-1 text-xs text-severity-critical">
                  {errors.title.message}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="meeting-url" className="block text-sm font-medium text-text">
                Meeting URL (Google Meet, Zoom, or Teams)
              </label>
              <Input
                id="meeting-url"
                type="url"
                placeholder="https://meet.google.com/abc-defg-hij"
                aria-invalid={Boolean(errors.meetingUrl)}
                className="mt-1"
                {...register('meetingUrl')}
              />
              {errors.meetingUrl ? (
                <p role="alert" className="mt-1 text-xs text-severity-critical">
                  {errors.meetingUrl.message}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="project-select" className="block text-sm font-medium text-text">
                Project (optional)
              </label>
              <Controller
                control={control}
                name="projectId"
                render={({ field }) => (
                  <Select
                    value={field.value ?? 'none'}
                    onValueChange={(val) => field.onChange(val === 'none' ? undefined : val)}
                  >
                    <SelectTrigger id="project-select" className="mt-1">
                      <SelectValue placeholder="Select a project" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No project</SelectItem>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div>
              <label htmlFor="analysis-mode" className="block text-sm font-medium text-text">
                Analysis Mode
              </label>
              <Controller
                control={control}
                name="analysisMode"
                render={({ field }) => (
                  <Select value={field.value ?? 'standard'} onValueChange={field.onChange}>
                    <SelectTrigger id="analysis-mode" className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="quick">Quick (transcript + screenshots)</SelectItem>
                      <SelectItem value="standard">Standard (+ keyframes 1/3s)</SelectItem>
                      <SelectItem value="deep">Deep (dense frames + Pro model)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="rounded-lg border border-border bg-bg p-3">
              <Controller
                control={control}
                name="consentConfirmed"
                render={({ field }) => (
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                    <Checkbox
                      checked={field.value === true}
                      onCheckedChange={(checked) =>
                        field.onChange(checked === true ? true : undefined)
                      }
                      className="mt-0.5"
                    />
                    <span className="text-text">
                      I confirm all meeting participants have been informed and consented to screen
                      and audio recording.
                    </span>
                  </label>
                )}
              />
              {errors.consentConfirmed ? (
                <p role="alert" className="mt-1.5 text-xs text-severity-critical">
                  {errors.consentConfirmed.message}
                </p>
              ) : null}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Starting...' : 'Create & Launch'}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

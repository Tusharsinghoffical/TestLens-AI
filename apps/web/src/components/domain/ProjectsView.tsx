'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderKanban, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import type { ApiResponse, ProjectRow } from '@testlens/shared';
import { EmptyState } from '@/components/domain/EmptyState';
import { useAuth } from '@/components/providers/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';

const projectFormSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required').max(120),
  description: z.string().trim().max(500).optional(),
});

type ProjectFormValues = z.infer<typeof projectFormSchema>;

export function ProjectsView() {
  const role = useAuth((s) => s.role);
  const isAdmin = role === 'admin';
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectRow | null>(null);

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects'],
    staleTime: 30_000,
    queryFn: async () => {
      const res = await fetch('/api/projects');
      const json = (await res.json()) as ApiResponse<ProjectRow[]>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: { name: '', description: '' },
  });

  const saveMutation = useMutation({
    mutationFn: async (values: ProjectFormValues) => {
      const url = editing ? `/api/projects/${editing.id}` : '/api/projects';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(values),
      });
      const json = (await res.json()) as ApiResponse<ProjectRow>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
    onMutate: async (values) => {
      await queryClient.cancelQueries({ queryKey: ['projects'] });
      const previous = queryClient.getQueryData<ProjectRow[]>(['projects']) ?? [];

      if (editing) {
        queryClient.setQueryData<ProjectRow[]>(
          ['projects'],
          previous.map((p) =>
            p.id === editing.id
              ? { ...p, name: values.name, description: values.description ?? null }
              : p,
          ),
        );
      }
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(['projects'], ctx.previous);
      }
      toast.error(err instanceof Error ? err.message : 'Failed to save project');
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      toast.success(editing ? 'Project updated' : 'Project created');
      setDialogOpen(false);
      setEditing(null);
      reset({ name: '', description: '' });
    },
  });

  function openCreate() {
    setEditing(null);
    reset({ name: '', description: '' });
    setDialogOpen(true);
  }

  function openEdit(project: ProjectRow) {
    setEditing(project);
    reset({ name: project.name, description: project.description ?? '' });
    setDialogOpen(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-muted">Organize QA sessions by product or application.</p>
        </div>
        {isAdmin ? (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Project</span>
          </Button>
        ) : null}
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-8 w-8" />}
          title="No projects yet"
          description={
            isAdmin
              ? 'Create a project to group QA sessions.'
              : 'Ask an organization admin to create a project.'
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <Card key={project.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle className="truncate">{project.name}</CardTitle>
                  <CardDescription className="mt-1 line-clamp-2">
                    {project.description || 'No description'}
                  </CardDescription>
                </div>
                {isAdmin ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${project.name}`}
                    onClick={() => openEdit(project)}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted">
                  Created {new Date(project.created_at).toLocaleDateString()}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {isAdmin ? (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editing ? 'Edit Project' : 'Create Project'}</DialogTitle>
              <DialogDescription>
                Projects help organize testing sessions and reports.
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={handleSubmit((values) => saveMutation.mutate(values))}
              noValidate
              className="mt-4 space-y-4"
            >
              <div>
                <label htmlFor="project-name" className="block text-sm font-medium">
                  Name
                </label>
                <Input id="project-name" className="mt-1" {...register('name')} />
                {errors.name ? (
                  <p role="alert" className="mt-1 text-xs text-severity-critical">
                    {errors.name.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="project-desc" className="block text-sm font-medium">
                  Description (optional)
                </label>
                <Textarea id="project-desc" className="mt-1" {...register('description')} />
                {errors.description ? (
                  <p role="alert" className="mt-1 text-xs text-severity-critical">
                    {errors.description.message}
                  </p>
                ) : null}
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? 'Saving...' : 'Save'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

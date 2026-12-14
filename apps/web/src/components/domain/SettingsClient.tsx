'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { ApiResponse } from '@testlens/shared';
import { ThemeToggle } from '@/components/domain/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

interface ProfilePayload {
  id: string;
  email: string | null;
  full_name: string | null;
  notification_preferences: {
    report_ready: boolean;
    analysis_failed: boolean;
    budget_warning: boolean;
    email_enabled: boolean;
  };
}

export function SettingsClient() {
  const [fullName, setFullName] = useState('');
  const [telemetryEnabled, setTelemetryEnabled] = useState(true);
  const [prefs, setPrefs] = useState({
    report_ready: true,
    analysis_failed: true,
    budget_warning: true,
    email_enabled: true,
  });

  const { data: profile } = useQuery({
    queryKey: ['settings', 'profile'],
    staleTime: 30_000,
    queryFn: async () => {
      const res = await fetch('/api/settings/profile');
      const json = (await res.json()) as ApiResponse<ProfilePayload>;
      if (!json.ok) throw new Error(json.error.message);
      setFullName(json.data.full_name ?? '');
      if (json.data.notification_preferences) {
        setPrefs(json.data.notification_preferences);
      }
      return json.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/settings/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fullName,
          notificationPreferences: prefs,
        }),
      });
      const json = (await res.json()) as ApiResponse<ProfilePayload>;
      if (!json.ok) throw new Error(json.error.message);
      return json.data;
    },
    onSuccess: () => toast.success('Settings saved'),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Save failed'),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-muted">Profile, theme, notifications, and desktop client.</p>
        </div>
        <ThemeToggle />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>{profile?.email ?? 'Account details'}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-sm">
            <label htmlFor="settings-fullname" className="block text-sm font-medium">
              Full Name
            </label>
            <Input
              id="settings-fullname"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notification Preferences</CardTitle>
          <CardDescription>Choose which alerts and emails you receive.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <label className="flex items-center gap-2">
            <Checkbox
              checked={prefs.report_ready}
              onCheckedChange={(v) => setPrefs((p) => ({ ...p, report_ready: v === true }))}
            />
            <span>Report ready alerts</span>
          </label>
          <label className="flex items-center gap-2">
            <Checkbox
              checked={prefs.analysis_failed}
              onCheckedChange={(v) => setPrefs((p) => ({ ...p, analysis_failed: v === true }))}
            />
            <span>Analysis failure alerts</span>
          </label>
          <label className="flex items-center gap-2">
            <Checkbox
              checked={prefs.budget_warning}
              onCheckedChange={(v) => setPrefs((p) => ({ ...p, budget_warning: v === true }))}
            />
            <span>Budget warning alerts (80% / 100%)</span>
          </label>
          <label className="flex items-center gap-2 border-t border-border pt-3">
            <Switch
              checked={prefs.email_enabled}
              onCheckedChange={(v) => setPrefs((p) => ({ ...p, email_enabled: v }))}
            />
            <span>Receive email notifications (Resend)</span>
          </label>

          <div className="pt-2">
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Preferences'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Privacy &amp; Telemetry</CardTitle>
        </CardHeader>
        <CardContent>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={telemetryEnabled} onCheckedChange={setTelemetryEnabled} />
            <span>Send anonymous crash telemetry (no tokens, URLs, transcripts, or images)</span>
          </label>
        </CardContent>
      </Card>

      <Card id="download">
        <CardHeader>
          <CardTitle>TestLens Desktop Capture App</CardTitle>
          <CardDescription>
            Required for screen + system audio recording and region screenshots.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <a
              href="https://github.com/testlens-ai/testlens/releases/latest"
              target="_blank"
              rel="noreferrer"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download Desktop Installer</span>
            </a>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

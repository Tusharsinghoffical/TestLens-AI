'use client';

import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const CONSENT_NOTICE =
  "Hi everyone — I'm recording this QA testing session with TestLens AI to capture screenshots and audio for bug reporting. Please let me know if you prefer not to be recorded.";

export function HelpClient() {
  async function copyConsent() {
    await navigator.clipboard.writeText(CONSENT_NOTICE);
    toast.success('Consent notice copied to clipboard');
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Help &amp; Quick Start</h1>
        <p className="text-sm text-muted">
          Setup, participant consent, voice commands, shortcuts, and troubleshooting.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Quick Start</CardTitle>
          <CardDescription>
            Record a meeting and generate an AI bug report in 3 steps.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-text">
            <li>
              Click <strong>Start Session</strong> on the Dashboard and paste your Meet/Zoom/Teams
              URL.
            </li>
            <li>
              Confirm participant consent and pick the screen or window in the TestLens desktop app.
            </li>
            <li>
              Capture screenshots or mark bugs during the call, then click <strong>Stop</strong> to
              upload &amp; analyze.
            </li>
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Consent Guidance</CardTitle>
          <CardDescription>
            Paste this notice in the meeting chat before starting capture.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <blockquote className="rounded-lg border border-border bg-bg p-3 text-sm text-text">
            {CONSENT_NOTICE}
          </blockquote>
          <Button type="button" variant="outline" size="sm" onClick={() => void copyConsent()}>
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span>Copy message for meeting chat</span>
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Voice Commands (Wake phrase: &ldquo;lens&rdquo;)</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1.5 text-sm">
              <li>
                <code className="font-mono text-xs">lens screenshot</code> — Full display screenshot
              </li>
              <li>
                <code className="font-mono text-xs">lens capture area</code> — Region capture
                overlay
              </li>
              <li>
                <code className="font-mono text-xs">lens mark bug</code> — Add marker + screenshot
              </li>
              <li>
                <code className="font-mono text-xs">lens pause / resume</code> — Pause or resume
              </li>
              <li>
                <code className="font-mono text-xs">lens mute / unmute</code> — Toggle microphone
              </li>
              <li>
                <code className="font-mono text-xs">lens stop session</code> +{' '}
                <code className="font-mono text-xs">confirm</code>
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Keyboard Shortcuts</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1.5 text-sm">
              <li>
                <code className="font-mono text-xs">Ctrl/Cmd + Shift + S</code> — Full screenshot
              </li>
              <li>
                <code className="font-mono text-xs">Ctrl/Cmd + Shift + A</code> — Area capture
              </li>
              <li>
                <code className="font-mono text-xs">Ctrl/Cmd + Shift + P</code> — Pause / Resume
              </li>
              <li>
                <code className="font-mono text-xs">Ctrl/Cmd + Shift + M</code> — Mute / Unmute
              </li>
              <li>
                <code className="font-mono text-xs">Ctrl/Cmd + Shift + V</code> — Push-to-talk
                fallback
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Troubleshooting</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div>
            <p className="font-semibold">No system audio on macOS / Linux</p>
            <p className="text-muted">
              System audio loopback requires Windows or macOS 13+. On macOS 13+, grant Screen &amp;
              System Audio Recording permission in System Settings &gt; Privacy &amp; Security.
            </p>
          </div>
          <div>
            <p className="font-semibold">OS permission prompts</p>
            <p className="text-muted">
              Ensure Microphone and Screen Recording permissions are enabled for TestLens AI, then
              restart the desktop client.
            </p>
          </div>
          <div>
            <p className="font-semibold">Firewall / Corporate Proxy</p>
            <p className="text-muted">
              Allow outbound HTTPS (port 443) to your Supabase project domain and WebSocket
              connections for Realtime updates.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

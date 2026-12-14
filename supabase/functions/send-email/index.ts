import { constantTimeEqual } from '../_shared/auth.ts';
import { handleCors, jsonErr, jsonOk } from '../_shared/cors.ts';
import { createServiceClient } from '../_shared/supabase.ts';

interface SendEmailBody {
  userId: string;
  type: 'report_ready' | 'budget_warning';
  subject: string;
  html: string;
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  const expectedSecret = Deno.env.get('WORKER_SECRET');
  const providedSecret = req.headers.get('x-worker-secret');
  if (!constantTimeEqual(providedSecret, expectedSecret)) {
    return jsonErr('UNAUTHORIZED', 'Invalid worker secret', 401);
  }

  let body: SendEmailBody;
  try {
    body = (await req.json()) as SendEmailBody;
  } catch {
    return jsonErr('BAD_REQUEST', 'Invalid JSON body', 400);
  }

  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!resendKey) {
    return jsonOk({ sent: false, reason: 'RESEND_API_KEY not configured' });
  }

  const supabase = createServiceClient();
  const { data: profile } = await supabase
    .from('profiles')
    .select('email, notification_preferences')
    .eq('id', body.userId)
    .maybeSingle();

  if (!profile?.email) {
    return jsonOk({ sent: false, reason: 'No recipient email' });
  }

  const prefs = (profile.notification_preferences ?? {}) as Record<string, boolean>;
  if (prefs['email_enabled'] === false || prefs[body.type] === false) {
    return jsonOk({ sent: false, reason: 'User opted out' });
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${resendKey}`,
    },
    body: JSON.stringify({
      from: 'TestLens AI <notifications@testlens.local>',
      to: [profile.email],
      subject: body.subject,
      html: body.html,
    }),
  });

  if (!res.ok) {
    return jsonErr('INTERNAL_ERROR', `Resend HTTP ${res.status}`, 502);
  }

  return jsonOk({ sent: true });
});

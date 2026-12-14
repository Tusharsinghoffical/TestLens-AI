import { NextResponse, type NextRequest } from 'next/server';
import { buildDesktopCallbackUrl, sanitizeNextPath } from '@/lib/auth/redirect';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = sanitizeNextPath(searchParams.get('next'));
  const isDesktop = searchParams.get('client') === 'desktop';

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  if (isDesktop) {
    return NextResponse.redirect(buildDesktopCallbackUrl(code));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}

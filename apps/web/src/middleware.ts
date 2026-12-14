import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseEnv } from '@/lib/supabase/env';

const PUBLIC_PATHS = new Set(['/', '/login', '/signup', '/auth/callback', '/api/health']);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) {
    return true;
  }
  return pathname.startsWith('/_next/') || pathname.startsWith('/favicon');
}

export async function middleware(request: NextRequest) {
  const { url, anonKey } = getSupabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, searchParams } = request.nextUrl;

  // Allow API routes to handle their own JSON 401/403 responses.
  if (pathname.startsWith('/api/')) {
    return response;
  }

  if (!user && !isPublicPath(pathname)) {
    const loginUrl = new URL('/login', request.url);
    const nextValue = `${pathname}${request.nextUrl.search}`;
    loginUrl.searchParams.set('next', nextValue);
    return NextResponse.redirect(loginUrl);
  }

  if (user && (pathname === '/login' || pathname === '/signup')) {
    const isDesktopClient = searchParams.get('client') === 'desktop';
    if (!isDesktopClient) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  if (user && pathname.startsWith('/admin')) {
    const { data: adminMemberships } = await supabase
      .from('memberships')
      .select('id')
      .eq('user_id', user.id)
      .eq('role', 'admin')
      .limit(1);

    if (!adminMemberships || adminMemberships.length === 0) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};

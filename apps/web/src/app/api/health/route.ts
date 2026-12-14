import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  const version = process.env['npm_package_version'] ?? '0.1.0';
  const commitSha = process.env['VERCEL_GIT_COMMIT_SHA'] ?? process.env['GITHUB_SHA'] ?? 'local';

  let dbStatus: 'ok' | 'unconfigured' | 'error' = 'unconfigured';

  if (process.env['NEXT_PUBLIC_SUPABASE_URL'] && process.env['SUPABASE_SERVICE_ROLE_KEY']) {
    try {
      const admin = createAdminClient();
      const { error } = await admin.from('organizations').select('id').limit(1);
      dbStatus = error ? 'error' : 'ok';
    } catch {
      dbStatus = 'error';
    }
  }

  return NextResponse.json({
    ok: dbStatus !== 'error',
    db: dbStatus,
    version,
    commitSha,
  });
}

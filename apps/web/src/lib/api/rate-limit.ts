import { createAdminClient } from '@/lib/supabase/admin';

export async function checkRateLimit(
  key: string,
  max: number,
  windowSec: number,
): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc('check_rate_limit', {
      _key: key,
      _max: max,
      _window_sec: windowSec,
    });

    if (error) {
      console.warn('[rate-limit] RPC failed, failing open:', error.message);
      return true;
    }

    return data !== false;
  } catch (err) {
    console.warn('[rate-limit] Unexpected error, failing open:', err);
    return true;
  }
}

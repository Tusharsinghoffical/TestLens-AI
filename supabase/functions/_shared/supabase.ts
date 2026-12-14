import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export function createServiceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createGatewayStorageAdapter(supabase: SupabaseClient) {
  return {
    async getCache(cacheKey: string) {
      const { data } = await supabase
        .from('ai_cache')
        .select('cache_key, task, provider, model, response_json, expires_at')
        .eq('cache_key', cacheKey)
        .maybeSingle();

      if (!data) return null;
      return {
        cacheKey: data.cache_key,
        task: data.task,
        provider: data.provider,
        model: data.model,
        responseJson: data.response_json,
        expiresAt: data.expires_at,
      };
    },
    async setCache(entry: {
      cacheKey: string;
      task: string;
      provider: string;
      model: string;
      responseJson: unknown;
      expiresAt: string;
    }) {
      await supabase.from('ai_cache').upsert({
        cache_key: entry.cacheKey,
        task: entry.task,
        provider: entry.provider,
        model: entry.model,
        response_json: entry.responseJson,
        expires_at: entry.expiresAt,
      });
    },
    async insertLog(entry: {
      orgId?: string;
      sessionId?: string;
      task: string;
      provider: string;
      model: string;
      inputTokens: number;
      outputTokens: number;
      latencyMs: number;
      costUsd: number;
      status: string;
      attempt: number;
      errorCode?: string;
    }) {
      await supabase.from('ai_logs').insert({
        org_id: entry.orgId ?? null,
        session_id: entry.sessionId ?? null,
        task: entry.task,
        provider: entry.provider,
        model: entry.model,
        input_tokens: entry.inputTokens,
        output_tokens: entry.outputTokens,
        latency_ms: entry.latencyMs,
        cost_usd: entry.costUsd,
        status: entry.status,
        attempt: entry.attempt,
        error_code: entry.errorCode ?? null,
      });
    },
  };
}

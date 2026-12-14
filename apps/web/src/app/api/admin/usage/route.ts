import { AppError, type AiCostDailyRow } from '@testlens/shared';
import { route } from '@/lib/api/handler';

export const GET = route(
  {
    roles: ['admin'],
  },
  async ({ supabase, membership }) => {
    if (!membership) {
      throw new AppError('FORBIDDEN', 'Admin membership required');
    }

    const [{ data: daily, error }, { data: latencies }, { data: recentSessions }] =
      await Promise.all([
        supabase
          .from('ai_cost_daily')
          .select('*')
          .eq('org_id', membership.orgId)
          .order('day', { ascending: false })
          .limit(90)
          .returns<AiCostDailyRow[]>(),
        supabase
          .from('ai_logs')
          .select('latency_ms')
          .eq('org_id', membership.orgId)
          .order('created_at', { ascending: false })
          .limit(500)
          .returns<Array<{ latency_ms: number }>>(),
        supabase
          .from('sessions')
          .select('created_at')
          .eq('org_id', membership.orgId)
          .order('created_at', { ascending: false })
          .limit(500)
          .returns<Array<{ created_at: string }>>(),
      ]);

    if (error) {
      throw new AppError('INTERNAL_ERROR', 'Failed to load usage metrics');
    }

    const rows = daily ?? [];
    const totalCalls = rows.reduce((acc, r) => acc + Number(r.calls), 0);
    const totalErrors = rows.reduce((acc, r) => acc + Number(r.error_count), 0);
    const errorRate = totalCalls > 0 ? totalErrors / totalCalls : 0;

    const sortedLat = (latencies ?? []).map((l) => l.latency_ms).sort((a, b) => a - b);
    const p95Index = sortedLat.length > 0 ? Math.floor(sortedLat.length * 0.95) : 0;
    const p95LatencyMs = sortedLat[Math.min(p95Index, Math.max(0, sortedLat.length - 1))] ?? 0;

    const sessionsByDayMap = new Map<string, number>();
    for (const s of recentSessions ?? []) {
      const day = s.created_at.slice(0, 10);
      sessionsByDayMap.set(day, (sessionsByDayMap.get(day) ?? 0) + 1);
    }
    const sessionsPerDay = Array.from(sessionsByDayMap.entries())
      .map(([day, count]) => ({ day, count }))
      .sort((a, b) => b.day.localeCompare(a.day));

    return {
      orgId: membership.orgId,
      daily: rows,
      errorRate,
      p95LatencyMs,
      sessionsPerDay,
    };
  },
);

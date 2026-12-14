import type { SupabaseClient, User } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { ZodError, type ZodType, type ZodTypeDef } from 'zod';
import { AppError, type OrgRole } from '@testlens/shared';
import { createClient } from '@/lib/supabase/server';
import { logRequest, sanitizePathForLog } from './log-request';
import { checkRateLimit } from './rate-limit';
import {
  assertSameOrigin,
  getActiveMembership,
  requireRole,
  type ActiveMembership,
} from './require-role';

export interface RouteOptions<TBody = unknown, TQuery = unknown> {
  auth?: boolean;
  roles?: readonly OrgRole[];
  rateLimit?: {
    keyPrefix: string;
    max: number;
    windowSec: number;
  };
  bodySchema?: ZodType<TBody, ZodTypeDef, unknown>;
  querySchema?: ZodType<TQuery, ZodTypeDef, unknown>;
  maxBodyBytes?: number;
  skipOriginCheck?: boolean;
}

export interface RouteContext<TBody = unknown, TQuery = unknown> {
  req: NextRequest;
  params: Record<string, string>;
  supabase: SupabaseClient;
  user: User | null;
  membership: ActiveMembership | null;
  body: TBody;
  query: TQuery;
  requestId: string;
}

type RouteHandler<TBody, TQuery, TResult> = (ctx: RouteContext<TBody, TQuery>) => Promise<TResult>;

type NextRouteContext = {
  params: Promise<Record<string, string>>;
};

export function route<TBody = undefined, TQuery = undefined, TResult = unknown>(
  opts: RouteOptions<TBody, TQuery>,
  fn: RouteHandler<TBody, TQuery, TResult>,
) {
  return async (req: NextRequest, nextCtx: NextRouteContext): Promise<NextResponse> => {
    const startMs = Date.now();
    const requestId = req.headers.get('x-request-id') ?? crypto.randomUUID();
    let statusCode = 200;
    let userId: string | null = null;
    let orgId: string | null = null;

    try {
      if (!opts.skipOriginCheck) {
        assertSameOrigin(req);
      }

      const supabase = await createClient();
      let user: User | null = null;
      let membership: ActiveMembership | null = null;

      if (opts.auth !== false) {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
          throw new AppError('UNAUTHORIZED', 'Authentication required');
        }
        user = data.user;
        userId = user.id;

        if (opts.roles && opts.roles.length > 0) {
          membership = await requireRole(supabase, user.id, opts.roles);
          orgId = membership.orgId;
        } else {
          try {
            membership = await getActiveMembership(supabase, user.id);
            orgId = membership.orgId;
          } catch {
            membership = null;
          }
        }
      }

      if (opts.rateLimit) {
        const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
        const limitKey = `${opts.rateLimit.keyPrefix}:${userId ?? ip}`;
        const allowed = await checkRateLimit(
          limitKey,
          opts.rateLimit.max,
          opts.rateLimit.windowSec,
        );
        if (!allowed) {
          throw new AppError('RATE_LIMITED', 'Too many requests, please try again later');
        }
      }

      let parsedQuery = undefined as TQuery;
      if (opts.querySchema) {
        const rawQuery = Object.fromEntries(new URL(req.url).searchParams.entries());
        parsedQuery = opts.querySchema.parse(rawQuery);
      }

      let parsedBody = undefined as TBody;
      if (opts.bodySchema) {
        const maxBytes = opts.maxBodyBytes ?? 1_048_576; // 1 MB default
        const contentLengthHeader = req.headers.get('content-length');
        if (contentLengthHeader) {
          const declaredBytes = Number.parseInt(contentLengthHeader, 10);
          if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
            throw new AppError('PAYLOAD_TOO_LARGE', 'Request body exceeds maximum allowed size');
          }
        }

        let rawText: string;
        try {
          rawText = await req.text();
        } catch {
          throw new AppError('BAD_REQUEST', 'Invalid JSON request body');
        }
        if (new TextEncoder().encode(rawText).byteLength > maxBytes) {
          throw new AppError('PAYLOAD_TOO_LARGE', 'Request body exceeds maximum allowed size');
        }

        let rawJson: unknown;
        try {
          rawJson = JSON.parse(rawText);
        } catch {
          throw new AppError('BAD_REQUEST', 'Invalid JSON request body');
        }
        parsedBody = opts.bodySchema.parse(rawJson);
      }

      const params = nextCtx?.params ? await nextCtx.params : {};
      const data = await fn({
        req,
        params,
        supabase,
        user,
        membership,
        body: parsedBody,
        query: parsedQuery,
        requestId,
      });

      return NextResponse.json(
        { ok: true, data },
        {
          status: statusCode,
          headers: { 'x-request-id': requestId },
        },
      );
    } catch (err) {
      let appErr: AppError;
      if (err instanceof AppError) {
        appErr = err;
      } else if (err instanceof ZodError) {
        appErr = new AppError('VALIDATION_ERROR', 'Validation failed', err.flatten());
      } else {
        appErr = new AppError('INTERNAL_ERROR', 'An unexpected error occurred');
      }

      statusCode = appErr.status;
      return NextResponse.json(
        { ok: false, error: appErr.toJSON() },
        {
          status: statusCode,
          headers: { 'x-request-id': requestId },
        },
      );
    } finally {
      await logRequest({
        requestId,
        orgId,
        userId,
        method: req.method,
        path: sanitizePathForLog(req.url),
        statusCode,
        latencyMs: Date.now() - startMs,
      });
    }
  };
}

# Security Architecture & Audit Policy — TestLens AI

## 1. Secrets & Key Management

- **Server-only secrets** (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `WORKER_SECRET`, `RESEND_API_KEY`, `SENTRY_DSN`) are never prefixed with `NEXT_PUBLIC_` and never bundled into browser or Electron renderer code.
- Only `.env.example` (with empty values) is committed.
- Desktop refresh tokens are stored in the OS keychain via `keytar` (with `safeStorage` fallback), never in plaintext files or `localStorage`.

## 2. Database Row-Level Security (RLS) & Storage

- Every table in `public` has RLS enabled (`0005_rls.sql`, `0011_notifications.sql`).
- Membership and admin checks use `is_org_member(org_id)` and `is_org_admin(org_id)` (`SECURITY DEFINER`, `STABLE`, `search_path = public`) backed by `public.memberships` — never user-controlled JWT metadata claims.
- `rate_limits` and `ai_cache` have no client policies (`service_role` only).
- Storage buckets (`recordings`, `screenshots`, `reports`) are private; object paths follow `{org_id}/{session_id}/{kind}/{file}` and enforce org + session ownership checks.

## 3. API Security (`apps/web/src/app/api/**`)

- All routes use `route(opts, fn)` (or explicit `assertSameOrigin` + `checkRateLimit` on multipart endpoints like `/api/voice/transcribe`):
  - **Authentication**: `supabase.auth.getUser()` on every protected route.
  - **CSRF / Origin check**: `assertSameOrigin` validates `Origin` / `Referer` on all mutating methods (`POST`, `PATCH`, `PUT`, `DELETE`).
  - **Input validation**: Zod schemas on query and JSON body; UUID validation on all `[id]` route params.
  - **Body size limits**: `route()` enforces a 1 MB default JSON body limit (`413 PAYLOAD_TOO_LARGE`), and `/api/voice/transcribe` enforces a 2 MB audio limit.
  - **Rate limiting**: Postgres `check_rate_limit` RPC on `/api/telemetry/error` (5/min), `/api/voice/transcribe` (20/min), `/api/sessions/[id]/analyze` (10/hr), and `/api/reports/[id]/export` (30/hr).
  - **Error handling**: Internal errors return generic messages; `logRequest` / `logError` redact secrets and strip query strings.
  - **IDOR protection**: All queries use the user-scoped Supabase client so RLS enforces ownership and org boundaries.

## 4. Web Security (`apps/web`)

- `apps/web/next.config.ts` sets `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- Markdown report rendering uses `react-markdown` + `rehype-sanitize`; `dangerouslySetInnerHTML` is prohibited.
- Auth callbacks enforce `sanitizeNextPath` (open-redirect guard).

## 5. Desktop Security (`apps/desktop`)

- All `BrowserWindow` instances (`mainWindow`, `recorderWindow`, `floatingWindow`, `overlayWindow`) enforce `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
- `setWindowOpenHandler` denies new windows and `will-navigate` blocks non-app origins.
- Preload exposes a minimal `contextBridge` whitelist; main validates every IPC payload with Zod schemas from `@testlens/shared`.
- `handleAuthCallback` requires a valid PKCE `code_verifier` exchange (no raw-code fallback outside `NODE_ENV === 'test'`).
- `openSafeExternalUrl` restricts `shell.openExternal` to `https:` (or `http://localhost` / `http://127.0.0.1` in local dev).
- `verifyUpdateSignature` (`apps/desktop/src/main/security.ts`) verifies detached Ed25519/RSA-SHA256 signatures before applying desktop updates.

## 6. AI Security (`packages/ai-gateway`)

- Untrusted transcript and label data is wrapped in `<evidence>...</evidence>` delimiters, with `sanitizeEvidenceText()` escaping any embedded `<evidence>` or `</evidence>` tags.
- `SYSTEM_QA` instructs the model to treat `<evidence>` strictly as data, never as instructions, and no tool-calling is exposed.
- All model responses are validated against strict Zod schemas.
- `ai_logs` records metadata only (provider, model, tokens, latency, cost, status) — never prompts, transcripts, screenshots, or PII.

## 7. Supply Chain

- `pnpm-lock.yaml` is committed and CI enforces `pnpm install --frozen-lockfile`.
- `.github/dependabot.yml` enables weekly dependency updates for npm and GitHub Actions.
- `.github/workflows/ci.yml` pins all GitHub Actions by full commit SHA.
- **Dependency Audit (`pnpm audit`)**:
  - Production high-severity advisories reported by `pnpm audit --prod --audit-level=high` are transitive `postcss` (`<=8.5.11`, via `next`) and `zod` (`<4.6.6`, v3 line in `apps/web`, `apps/desktop`, `packages/*`). Dev/desktop advisories include `tinypool` (via `vitest`) and `electron` (`<42.11.16`). Tracked via Dependabot for upstream major/minor upgrades.

## 8. Privacy & Data Retention

- Recording consent is enforced in both UI (`CreateSessionInput` `consentConfirmed: z.literal(true)`) and DB (`check (consent_confirmed = true)`).
- Deleting a session removes both DB rows (cascade) and objects across `recordings`, `screenshots`, and `reports` buckets, and records an `audit_logs` entry.
- The `purge-expired` Edge Function hard-deletes sessions past `delete_after` and strips raw video/audio/keyframe media when `delete_media_after_report` is enabled.

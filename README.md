# TestLens AI

TestLens AI turns plain-language product requirements into reviewable test plans. This repository includes a Next.js App Router application, Supabase-backed authentication and tenant foundations, a protected multi-provider AI endpoint, and the product and operations blueprint below.

## 1. Product requirements document (PRD)

### Problem statement
Teams spend time translating feature descriptions into consistent, complete test coverage. TestLens AI helps teams draft test scenarios from natural language and keep the resulting work in a shared, access-controlled workspace.

### Target users and personas
- **QA engineer Maya:** needs clear positive, negative, and boundary scenarios before a release.
- **Product manager Jordan:** wants to review coverage without writing test syntax.
- **Engineering lead Sam:** needs repeatable workspace access rules and an auditable AI workflow.

### Features
- **MVP:** Supabase email/password sign-up and sign-in; protected workspace; AI test-plan generation; Gemini/Groq routing with optional local fallback; per-user rate limit; AI interaction audit log; tenant-aware schema; private workspace storage; responsive dashboard.
- **Future scope:** project and plan editing/deletion, invitations and role management, plan export/import, file upload UI, in-app notifications, billing, usage metering, provider-level cost accounting, and richer analytics.

### Functional requirements
1. Authenticate users through Supabase Auth; unauthenticated users cannot use the dashboard or AI API.
2. Validate every AI request server-side and enforce an authenticated per-user request quota.
3. Prefer Groq for fast requests and Gemini for complex reasoning, retry transient provider failures once, and fall back to another configured provider (including an optional OpenAI-compatible local endpoint).
4. Record successful and failed AI interactions with the authenticated user, selected provider/model, status, and latency. Logs are private to the user/workspace.
5. Organize projects, plans, workspace roles, and storage paths by tenant, with PostgreSQL RLS as the enforcement boundary.
6. Never expose provider keys or the Supabase service-role key to browser code.

### Non-functional requirements
- Strict TypeScript; server-side secrets; responsive accessible UI; least-privilege RLS; parameterized database access; bounded upstream requests; deterministic API errors; private-by-default storage.
- Target 99.9% application availability when hosting/provider plans support it; AI response latency under 8 seconds at p95 for fast routing, excluding provider incidents.
- Retain AI prompts and output only as long as needed for audit history; production deployments should define a deletion and retention policy before onboarding sensitive data.

### KPIs
- Median time from feature description to first reviewable test plan.
- Generated plan acceptance/edit rate; test-case coverage by project; AI fallback rate and error rate.
- Active workspaces, weekly active QA users, and time saved reported by users.
- p50/p95 generation latency, rate-limit rejections, and AI cost per accepted plan.

### Risks and mitigation
- **Incorrect/incomplete generated tests:** mark output as a draft; require human review and approval.
- **Provider outage or changing API:** provider abstraction, bounded retries, fallback, model configuration via environment variables.
- **Prompt or output leakage:** authenticate, enforce RLS, keep secrets server-only, minimize logs and establish a retention policy.
- **Prompt injection in user content:** treat input as data; do not grant the model tools or credentials; validate and review generated output.
- **AI cost abuse:** authenticated quotas, maximum prompt size, provider timeouts, usage monitoring, and per-workspace budgets before scaling.
- **Tenant isolation mistakes:** RLS on every tenant table and storage object; automated policy review before adding tables.

## 2. System architecture

### High-level architecture diagram
```text
Browser (Next.js App Router, TypeScript, Tailwind)
  ├─ Supabase Auth session cookies ───────────────┐
  ├─ Dashboard / AI Studio                        │
  └─ POST /api/ai → Zod validation → auth + quota │
                         │                         │
                         ├─ Gemini API (complex)    │
                         ├─ Groq API (fast)         │
                         └─ Local OpenAI-compatible fallback
                         │
                         └─ Supabase PostgreSQL (RLS, logs, projects)
                              └─ Supabase private Storage
```

### Data flow
1. Supabase Auth issues the session. `src/proxy.ts` refreshes cookies and checks the user; page and API handlers also verify the user at their trust boundary.
2. The AI API parses JSON with Zod, applies the database-backed atomic rate-limit RPC, and chooses the provider order.
3. The server calls the provider with a 30-second timeout, retries transient failures once, and proceeds to the next configured provider.
4. The API saves a generated plan and interaction audit record through the user's Supabase session (subject to RLS), then returns the generated text. Provider credentials never enter the client.

### Auth flow
Email/password sign-in/up uses `@supabase/ssr` browser clients. Cookie-backed server clients call `auth.getUser()` (not an unverified decoded token) to protect server-rendered pages and API routes. The proxy refreshes sessions and redirects dashboard traffic to `/login`; APIs return 401/503 JSON responses. Supabase JWT verification and database RLS remain mandatory even when a route is protected.

### API flow
`POST /api/ai` accepts `{ "workspaceId": "<uuid>", "prompt": "...", "complexity": "fast" | "complex", "projectId": "<optional uuid>" }`, limits prompts to 8–8,000 characters and bodies to 64 KiB, and returns `{ result, provider, model, latencyMs, planId }`. `POST /api/projects` accepts a workspace UUID, project name, and optional description. Errors use 400, 401, 403, 404, 413, 429, 502, or 503 without leaking provider responses.

### AI routing logic
- Fast: Groq → Gemini → optional local model.
- Complex: Gemini → Groq → optional local model.
- Each configured provider receives at most two attempts; only timeout/network/5xx failures retry the same provider. A provider rejection advances to the next provider. If no provider is configured, generation fails safely.
- Set an OpenAI-compatible local endpoint such as `http://127.0.0.1:11434`; it is optional and must be reachable from the server runtime. Never expose it as a browser-side integration.

### Scaling strategy
Use stateless Next.js server functions and Supabase connection pooling; retain atomic quota enforcement in Postgres or move it to a managed distributed limiter if traffic exceeds database capacity. Add queues for long-running generation, provider circuit breakers, workload partitions, and read replicas only after measured bottlenecks justify them. Vercel and Supabase are the supported deployment targets; no AWS services are required.

## 3. Database design (Supabase)

The initial migration is `supabase/migrations/20261214000000_initial_schema.sql`.

| Table | Purpose and key relationships |
|---|---|
| `profiles` | One row per `auth.users` account; user-owned display metadata. |
| `workspaces` | Tenant root, owned by a creator. |
| `workspace_members` | Workspace/user join with `owner`, `admin`, `editor`, or `viewer` role. |
| `projects` | Workspace-owned project metadata. |
| `test_plans` | Workspace-owned prompt/output draft; may reference a project. |
| `ai_interactions` | User/workspace-scoped success/failure audit with provider, model, latency and prompt/output. |
| `request_limits` | Private atomic per-user API quota counters; direct client access revoked. |

Foreign keys cascade tenant-owned data on workspace deletion, use restrictive deletes for actor references, and index common workspace/time and project/time queries. Text lengths, roles, plan status, provider names, and nonnegative latency are constrained. A signup trigger creates a profile, starter workspace, and owner membership. `is_workspace_member`, `can_edit_workspace`, and `consume_api_rate_limit` are narrowly scoped `SECURITY DEFINER` functions with a fixed search path; quota inputs are bounded and the upsert is atomic.

RLS is enabled on every application table. Workspace members can read tenant data; editors/admins/owners can write project and plan data; AI logs are limited to the authenticated user and their workspace. The private `workspace-files` bucket expects object paths prefixed with the workspace UUID, and storage policies check membership/role from that prefix. No service-role key is needed for normal user requests. Review the policies whenever introducing a table or RPC.

## 4. Project structure

```text
src/
  app/
    api/ai/route.ts       Authenticated, validated AI endpoint
    api/projects/route.ts Authenticated project creation endpoint
    login/page.tsx        Sign-in and sign-up screen
    icon.svg              TestLens favicon
    globals.css           Tailwind import and responsive design system
    layout.tsx            Root metadata and layout
    page.tsx              Protected workspace dashboard
  components/
    dashboard.tsx         Dashboard and interactive AI Studio
    login-form.tsx        Supabase email/password form
  lib/
    ai/gateway.ts         Provider selection, retry, and fallback
    http/read-json-body.ts Bounded streaming JSON request parser
    supabase/client.ts    Browser Supabase client
    supabase/server.ts    Cookie-aware server Supabase client
    supabase/storage.ts   Validated uploads and short-lived private URLs
  proxy.ts                Session refresh and route protection
supabase/migrations/      PostgreSQL schema, roles, functions, and RLS
.env.example             Names of required/optional environment variables
next.config.ts            Production security response headers
```

Keep UI components free of database policy logic, keep provider calls in the AI gateway, and keep authentication at both proxy and handler boundaries. Future modules should be introduced by domain (projects, plans, storage) rather than one oversized route file.

## 5. Authentication system

The browser and server clients use `@supabase/ssr`; the cookie adapter in `src/lib/supabase/server.ts` tolerates read-only server component rendering, while `src/proxy.ts` applies refreshed cookies to the outgoing response. Auth is email/password with optional email confirmation controlled in Supabase Auth settings. Every protected handler must call `auth.getUser()` and use the user's session for data access. JWTs are HttpOnly/SameSite-managed by Supabase SSR cookies; do not manually copy tokens into local storage or trust unsigned client claims.

## 6. API layer design

The APIs are `POST /api/ai` and `POST /api/projects`. Request parsing uses Zod, payload and field lengths are bounded, and responses contain safe, stable errors. Authenticated AI calls consume the `consume_api_rate_limit` SQL RPC (15 requests/minute); the limit is fixed in the function and its counter is atomic across application instances. Project creation validates the editor role and relies on RLS for tenant ownership. Add request IDs and structured server logs as the API surface grows. Use explicit CORS allowlists if a separate client origin is introduced.

## 7. AI service layer

`src/lib/ai/gateway.ts` is the provider-neutral gateway. Provider-specific transport, model names, retry limits, timeout behavior, and fallback ordering stay server-side. Gemini uses the `x-goog-api-key` header; Groq authenticates with its server-side authorization header; optional local inference uses an OpenAI-compatible chat-completions shape. Output is returned as text for human review; no model output is executed as code or SQL. Interaction rows record the prompt and result for audit, so production operators must set access, retention, and deletion policies appropriate to their data classification. Cost controls start with request quotas, prompt limits, and model selection; add token-aware budgets when provider usage metadata is integrated.

## 8. UI/UX design system

- **Colors:** ink `#1d2735`, canvas `#f7f8fa`, white surfaces, muted slate, and violet `#735cf4` primary; green/orange signal positive/review states.
- **Typography:** system sans stack; compact labels and clear heading hierarchy; avoid remote font dependencies.
- **Spacing:** 4px rhythm, 8–15px card radii, 13–39px responsive page gutters.
- **Components:** sidebar navigation, workspace switcher, metric cards, status badges, data table, activity feed, modal AI form, accessible form states and notifications/errors.

## 9. Core features implementation

The protected dashboard reads project, saved-plan, workspace-member, and AI-interaction data from Supabase under RLS. Users with an editor role can create projects; the AI Studio submits a prompt, optionally associates it with a project, transactionally saves a draft plan and interaction log, and renders provider/model metadata and errors. Recent plans and interaction activity are shown in the workspace tables. Coverage metrics and in-app notification delivery require test execution and notification data, so they are not represented as fabricated values.

## 10. State management

Use local React state for the small current interaction surface (login, navigation, AI form/results). Supabase owns the auth session and refresh. The workspace selector scopes dashboard reads and write requests to a membership already verified by RLS. No client-side global store is needed yet; add a query cache or a small shared context when cross-page server data is introduced, and never cache credentials in browser state.

## 11. File storage system

The migration creates a private `workspace-files` bucket with a 10 MiB file limit. `src/lib/supabase/storage.ts` validates file size/type, creates opaque object paths under `<workspace-uuid>/`, and issues signed URLs that expire after 60 seconds. Storage RLS independently verifies workspace membership and editor role; the helper does not treat the client-supplied path as authorization. Add the upload UI and server-side content inspection before accepting untrusted production files.

## 12. Role-based access control (RBAC)

Workspace memberships use `owner`, `admin`, `editor`, and `viewer`. Owners/admins manage memberships; editors may create and edit projects/plans; viewers can read; all data access is additionally scoped by workspace membership. The dashboard hides write actions from viewers, while API role checks and database RLS remain authoritative. Add role-specific management APIs/UI only after server-side role checks and tests are in place.

## 13. Security design

- Secrets are server-only environment variables; only the Supabase URL and public anon/publishable key use `NEXT_PUBLIC_` prefixes.
- Supabase RLS provides tenant/user isolation; API handlers validate auth independently of the proxy; rate limits are atomic and server-enforced.
- Zod bounds untrusted prompt input; React escapes rendered text; model output is plain text and never evaluated.
- Next.js headers set content type sniffing, framing, referrer, permissions, and a restrictive CSP. Keep CSP changes reviewed with deployment requirements.
- Supabase cookies and same-origin JSON POSTs provide the session boundary; configure allowed origins and Auth redirect URLs in Supabase, and do not add wildcard credentialed CORS.
- Use private buckets and signed links, avoid secrets in logs, rotate provider keys, review dependency advisories, and define prompt/output retention.

## 14. Performance optimization

Use server-rendered protected pages, keep the dashboard interaction bundle isolated, and defer loading future charts/editors until requested. Database indexes cover workspace/time and project/time lookup. The server AI call is bounded to 30 seconds; rate limiting controls expensive calls. Add pagination, caching of non-sensitive reference data, debounce for search, and query-plan inspection as real data volume grows. Do not cache personalized responses across tenants.

## 15. Logging and monitoring

`ai_interactions` stores per-user provider/model, prompt/output, success/failure, latency, and timestamp. Do not store provider response bodies or credentials in server logs. Add structured request IDs, provider status metrics, quota dashboards, and an external error-tracking integration after choosing a privacy/retention policy. The MVP's database log is user-RLS protected; operational metrics should use a separate privileged telemetry path with redaction.

## 16. Testing strategy

The repository currently has no test runner or existing test suite. Use the existing `npm run lint`, `npx tsc --noEmit`, and `npm run build` checks for this baseline. Before production, add focused unit tests for provider ordering/retry and schema rejection, API integration tests for auth/RLS/rate limiting, SQL policy tests with two distinct users/workspaces, and browser tests for sign-up, dashboard, and AI error/success states. Use local Supabase test credentials only; never commit secrets.

## 17. Deployment guide

1. Create a Supabase project and configure email Auth, site URL, and allowed redirects.
2. Apply `supabase/migrations/20261214000000_initial_schema.sql` using Supabase CLI or the SQL editor; verify RLS and Storage policies before loading real data.
3. In Vercel, import the repository, select the Next.js preset, and set the variables below for each environment. Use the Supabase project URL/public anon or publishable key and server-only AI keys.
4. Deploy; verify `/login`, authenticated `/`, `POST /api/ai`, and provider fallback with test accounts.

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public anon/publishable key; RLS protects access |
| `GEMINI_API_KEY` | At least one AI provider | Server-only Gemini credential |
| `GROQ_API_KEY` | At least one AI provider | Server-only Groq credential |
| `GEMINI_MODEL` | No | Defaults to `gemini-2.5-flash` |
| `GROQ_MODEL` | No | Defaults to `llama-3.3-70b-versatile` |
| `LOCAL_LLM_BASE_URL` | No | Server-reachable OpenAI-compatible local endpoint |
| `LOCAL_LLM_MODEL` | No | Defaults to `llama3.2` |

Never set the Supabase service-role key in the browser or commit real `.env` files. Vercel is the frontend/API host; Supabase is the database, auth, and storage host. No AWS infrastructure is used.

## 18. Documentation and developer setup

```bash
npm install
cp .env.example .env.local
# Fill in Supabase and at least one AI provider credential.
npm run dev
```

Prerequisites: Node.js 20.9 or newer and npm. Run `npm run lint`, `npx tsc --noEmit`, and `npm run build` before deployment. `POST /api/ai` accepts `workspaceId`, `prompt` (8–8,000 characters), optional `complexity` (`fast` or `complex`), and optional `projectId`. The success response includes `result`, `provider`, `model`, `latencyMs`, and `planId`; clients should handle 400, 401, 403, 404, 413, 429, 502, and 503. `POST /api/projects` creates a project in the selected workspace. Migration/RLS policy changes must be reviewed together and applied through the Supabase migration workflow.

## 19. Scaling strategy

- **Database:** follow measured query plans, keep tenant/time indexes, use Supabase pooling and backups, and archive/delete interaction payloads under the retention policy. Partition large audit tables only after measuring.
- **API:** deploy stateless Next.js routes on Vercel, use database-backed quota counters across instances, add queue-based async generation and idempotency for long tasks.
- **AI cost:** route simple tasks to a fast/low-cost model, use complex reasoning selectively, cap input/output, monitor provider fallback and latency, enforce workspace budgets, and evaluate local inference only when operating cost and privacy justify it.
- **Operations:** alert on error/fallback/latency/limit trends, validate disaster recovery and key rotation, and capacity-test Supabase/hosting/provider quotas before increasing traffic.

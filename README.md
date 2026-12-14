# TestLens AI

AI-powered QA testing assistant that records shared meeting screens and audio, captures evidence-linked screenshots, and generates structured bug reports.

## Monorepo Layout

- `apps/web` — Next.js App Router web application ("AI Panel", reports, admin)
- `apps/desktop` — Electron + Vite desktop capture client & floating widget
- `apps/extension` — Chrome MV3 browser extension
- `packages/shared` — Shared Zod schemas, types, constants, and error utilities (`@testlens/shared`)
- `packages/ai-gateway` — Model routing, retries, fallback, caching, and logging (`@testlens/ai-gateway`)
- `packages/config` — Shared TypeScript, ESLint, and Prettier configurations (`@testlens/config`)
- `supabase/` — Database migrations, RLS policies, and Edge Functions

## Getting Started

```bash
pnpm install
cp .env.example .env.local
```

## Scripts

- `pnpm dev` — Run all apps/packages in development mode
- `pnpm build` — Build all apps and packages
- `pnpm lint` — Run ESLint across the workspace
- `pnpm typecheck` — Run TypeScript typechecking across the workspace
- `pnpm test` — Run unit and component tests across the workspace
- `pnpm test:all` — Run typecheck, lint, 80%+ package coverage gates (`@testlens/shared`, `@testlens/ai-gateway`), all workspace unit/component tests, and production builds

### Full Local Integration & E2E Testing

When Docker and Playwright browsers are installed locally:

```bash
# 1. Start local Supabase, apply migrations + deterministic seed, and run pgTAP RLS/RPC tests
npx supabase start
npx supabase db reset
npx supabase test db

# 2. Run API integration tests against local Supabase + Next.js
RUN_LOCAL_INTEGRATION=1 pnpm --filter web test

# 3. Run Playwright Web E2E (including axe accessibility & dark mode smoke tests)
pnpm --filter web test:e2e

# 4. Run Playwright Electron E2E
RUN_ELECTRON_E2E=1 pnpm --filter web exec playwright test ../desktop/e2e/recorder.spec.ts
```

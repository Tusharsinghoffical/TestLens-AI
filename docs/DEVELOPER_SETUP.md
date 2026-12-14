# Developer Setup

## Prerequisites

- **Node.js**: 20.x (LTS)
- **pnpm**: 10.x or 12.x (`corepack enable`)
- **Docker** + **Supabase CLI**: required for local database, pgTAP tests, and Edge Functions

## Quick Start

```bash
pnpm install
cp .env.example .env.local
```

Start local Supabase and apply schema + deterministic seed data:

```bash
npx supabase start
npx supabase db reset
npx supabase test db
```

Run the web app, desktop app, or full workspace:

```bash
pnpm dev
```

## Testing & Verification

```bash
# Full local verification (typecheck, lint, 80% package coverage gates, unit/component tests, build)
pnpm test:all

# Offline AI pipeline evals against synthetic fixtures
pnpm eval

# Local API integration tests (requires running supabase + web server)
RUN_LOCAL_INTEGRATION=1 pnpm --filter web test

# Playwright Web E2E (including axe accessibility & dark mode smoke tests)
pnpm --filter web test:e2e
```

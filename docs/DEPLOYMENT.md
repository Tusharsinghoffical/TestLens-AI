# Deployment Guide — TestLens AI

## 1. Supabase Production & Preview Setup

1. Create **two** Supabase projects:
   - **Production** (`testlens-prod`)
   - **Preview / Staging** (`testlens-preview`) — used for Vercel Preview deployments so PRs never touch production data.
2. Enable `pg_cron`, `pg_net`, and `vault` extensions in the Supabase Dashboard (**Database → Extensions**).
3. Store the worker secret and project URL in Supabase Vault before running cron schedules:
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   select vault.create_secret('<random-64-char-worker-secret>', 'worker_secret');
   ```
4. Configure GitHub Actions environment `production` with **Required reviewers** enabled so `.github/workflows/deploy-supabase.yml` pauses for manual approval before running `supabase db push` and `supabase functions deploy`.

## 2. Vercel Monorepo Configuration

- **Root Directory**: `apps/web`
- **Include files outside Root Directory**: Enabled (automatically includes `packages/shared` and `packages/ai-gateway` via `vercel.json` at repo root).
- **Install Command**: `pnpm install --frozen-lockfile`
- **Build Command**: `pnpm --filter @testlens/shared build && pnpm --filter @testlens/ai-gateway build && pnpm --filter web build`
- **Preview Deployments**: Scope preview environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) to the Preview Supabase project.

## 3. Environment Variables

| Variable                        | Scope                 | Description                                      |
| ------------------------------- | --------------------- | ------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`      | Web (Public), Desktop | Supabase project URL                             |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Web (Public), Desktop | Supabase anonymous/public key                    |
| `NEXT_PUBLIC_APP_URL`           | Web (Public)          | Canonical web origin (`https://app.testlens.ai`) |
| `SUPABASE_SERVICE_ROLE_KEY`     | Web (Server), Edge    | Service role key (never expose to client)        |
| `GEMINI_API_KEY`                | Web (Server), Edge    | Google Gemini API key                            |
| `GROQ_API_KEY`                  | Web (Server), Edge    | Groq API key (Whisper + fallback LLM)            |
| `OLLAMA_ENABLED`                | Web (Server), Edge    | `"true"` to enable local Ollama fallback         |
| `OLLAMA_BASE_URL`               | Web (Server)          | Ollama server URL                                |
| `WORKER_SECRET`                 | Edge, Vault           | Shared secret for `x-worker-secret`              |
| `RESEND_API_KEY`                | Edge (`send-email`)   | Optional Resend API key for email notifications  |
| `SENTRY_DSN`                    | Web (Server)          | Optional Sentry DSN for error reporting          |
| `WEB_URL`                       | Desktop               | Web app origin for PKCE sign-in                  |

## 4. Desktop Releases (`.github/workflows/release-desktop.yml`)

1. Tag a release (`git tag v0.1.0 && git push origin v0.1.0`).
2. `electron-builder` builds Windows (`.exe` NSIS), macOS (`.dmg`), and Linux (`.AppImage`) using `apps/desktop/electron-builder.yml` and publishes to GitHub Releases.
3. Apple notarization runs automatically when `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, and `APPLE_TEAM_ID` secrets are configured, and is skipped cleanly if absent.
4. `electron-updater` verifies update signatures (`verifyUpdateCodeSignature: true` + `verifyUpdateSignature` in `apps/desktop/src/main/security.ts`).

## 5. Weekly Database Backups (`.github/workflows/backup-db.yml`)

- Runs every Sunday at `03:00 UTC` (`pg_dump -Fc` encrypted with AES-256 via `gpg --symmetric` using `BACKUP_ENCRYPTION_PASSPHRASE`).
- Stores encrypted `.dump.gpg` artifacts for 30 days.

# Operations Runbook & Go-Live Checklist — TestLens AI

## 1. Stuck Analysis Jobs

- **Automated recovery**: `pg_cron` resets `job_steps` stuck in `running` for `> 10 minutes` back to `pending` and marks `sessions` stuck in `processing` for `> 60 minutes` as `failed`.
- **Manual intervention**:
  1. Inspect failed/stuck steps in SQL:
     ```sql
     select id, session_id, step_name, status, attempts, last_error, locked_at
     from public.job_steps
     where status in ('running', 'failed')
     order by updated_at desc limit 25;
     ```
  2. Re-queue a stuck step:
     ```sql
     update public.job_steps
     set status = 'pending', locked_at = null
     where id = '<step_id>';
     ```
  3. Trigger the worker manually or retry from the UI (**Retry analysis** -> `POST /api/sessions/[id]/analyze`).

## 2. AI Provider Outage

- `packages/ai-gateway` automatically retries transient `408`/`429`/`5xx` errors (up to 3 attempts with exponential backoff + jitter) and falls back from **Gemini** to **Groq** (and **Ollama** if `OLLAMA_ENABLED=true`).
- Check `/admin` → **Usage** and **Errors** tabs for provider error spikes (`error_events` where `source = 'edge'`).
- Override model routing without code deploys by updating env vars (`GEMINI_VISION_MODEL`, `GROQ_REASONING_MODEL`, etc.) in Vercel and Supabase Edge Function secrets.

## 3. Rotating Keys & Secrets

1. **Worker Secret (`WORKER_SECRET`)**:
   - Generate a new 64-char secret.
   - Update Supabase Edge Function secrets (`supabase secrets set WORKER_SECRET=...`) and Supabase Vault (`vault.update_secret`).
2. **AI Provider Keys (`GEMINI_API_KEY`, `GROQ_API_KEY`)**:
   - Rotate in Vercel Environment Variables and Supabase Edge Function secrets, then redeploy Edge Functions if needed.
3. **Supabase Service Role Key**:
   - Rotate in Supabase Dashboard, then immediately update `SUPABASE_SERVICE_ROLE_KEY` in Vercel and GitHub Environment secrets.

## 4. Restoring from Encrypted Weekly Backup

1. Download `testlens-db-<run_id>.dump.gpg` from GitHub Actions artifacts (`backup-db.yml`).
2. Decrypt using `BACKUP_ENCRYPTION_PASSPHRASE`:
   ```bash
   gpg --batch --yes --passphrase "$BACKUP_ENCRYPTION_PASSPHRASE" \
     --decrypt -o restore.dump testlens-db-<run_id>.dump.gpg
   ```
3. Restore to target PostgreSQL database:
   ```bash
   pg_restore --no-owner --no-acl --clean --if-exists -d "$TARGET_DB_URL" restore.dump
   rm -f restore.dump
   ```

---

## Go-Live Checklist

- [ ] All Supabase migrations applied (`supabase db push`) and pgTAP tests passing (`supabase test db`)
- [ ] `pg_cron` schedules and Vault secrets (`project_url`, `worker_secret`) verified
- [ ] Edge Functions (`start-analysis`, `run-step`, `purge-expired`, `send-email`) deployed with production secrets
- [ ] Vercel Production and Preview environments point to separate Supabase projects
- [ ] Security headers (`CSP`, `HSTS`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`) verified on production URL
- [ ] `GET /api/health` returns `{ ok: true, db: "ok" }`
- [ ] `GET /api/docs` returns valid OpenAPI 3.0.3 JSON
- [ ] Desktop installers signed & published via `v*` tag (`release-desktop.yml`)
- [ ] Weekly encrypted backup workflow (`backup-db.yml`) tested via `workflow_dispatch`
- [ ] `pnpm test:all` passing with 0 errors and >= 80% coverage on `packages/*`

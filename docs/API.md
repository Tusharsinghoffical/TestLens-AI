# TestLens AI API Reference

The live OpenAPI 3.0.3 specification is generated directly from Zod schemas via `@asteasolutions/zod-to-openapi` and served at:

- `GET /api/docs`

## Response Envelope

All API routes wrapped with `route(...)` return a consistent JSON envelope and include an `x-request-id` header:

- **Success**: `{ "ok": true, "data": ... }`
- **Error**: `{ "ok": false, "error": { "code": "...", "message": "...", "details"?: ... } }`

## Security Controls

- **Authentication**: Supabase JWT cookie or `Authorization: Bearer <token>` validated via `supabase.auth.getUser()`.
- **Origin / CSRF Check**: Mutating requests (`POST`, `PATCH`, `PUT`, `DELETE`) verify `Origin` / `Referer` against the app origin.
- **Body Size Limits**: 1 MB default for JSON payloads (`413 PAYLOAD_TOO_LARGE`); 2 MB for `/api/voice/transcribe` audio.
- **Rate Limits**:
  - `POST /api/telemetry/error`: 5 req / min
  - `POST /api/voice/transcribe`: 20 req / min
  - `POST /api/sessions/[id]/analyze`: 10 req / hour
  - `GET /api/reports/[id]/export`: 30 req / hour

## Core Endpoints

| Method   | Path                            | Auth / Role   | Description                                                      |
| -------- | ------------------------------- | ------------- | ---------------------------------------------------------------- |
| `GET`    | `/api/health`                   | Public        | Returns service, DB connectivity, version, and commit SHA        |
| `GET`    | `/api/docs`                     | Public        | Returns generated OpenAPI 3.0.3 JSON                             |
| `GET`    | `/api/sessions`                 | Authenticated | Paginated session list (`page`, `pageSize <= 50`, `status`, `q`) |
| `POST`   | `/api/sessions`                 | Authenticated | Create session (requires `consentConfirmed: true`)               |
| `GET`    | `/api/sessions/[id]`            | Owner / Admin | Fetch session details                                            |
| `PATCH`  | `/api/sessions/[id]`            | Owner / Admin | Update title, status, or timestamps                              |
| `DELETE` | `/api/sessions/[id]`            | Owner / Admin | Hard-delete session, storage objects, and write audit log        |
| `POST`   | `/api/sessions/[id]/assets`     | Owner / Admin | Register uploaded asset & enforce org storage quota              |
| `GET`    | `/api/sessions/[id]/signed-url` | Owner / Admin | Generate 5-minute signed storage URL                             |
| `POST`   | `/api/sessions/[id]/analyze`    | Owner / Admin | Enqueue idempotent analysis job                                  |
| `PATCH`  | `/api/issues/[id]`              | Org Member    | Update issue status (`open`, `confirmed`, `dismissed`, `fixed`)  |
| `GET`    | `/api/reports/[id]/export`      | Owner / Admin | Export 8-section Markdown or PDF report                          |
| `GET`    | `/api/admin/usage`              | Admin         | Organization AI cost, latency, and session usage                 |

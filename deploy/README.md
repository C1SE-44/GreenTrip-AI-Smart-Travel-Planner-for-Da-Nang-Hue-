# Internal demo deployment configuration

This is a preparation guide, not a record of a deployment. PostgreSQL schema/QA blockers from G5.1 must be resolved first. Do not run migrations against production as part of this checklist.

## Topology and required values

Use one backend container and one Uvicorn worker. Compose serves one chosen HTTPS origin through Caddy, with `/api` proxied to the backend. Choose the domain yourself; this guide does not select a provider or hostname.

Configure these in a private `.env` or secret manager:

| Variable | Required value |
|---|---|
| `DOMAIN` | Your domain hostname, without scheme/path; DNS must point to the demo host |
| `FRONTEND_URL` | `https://` plus that hostname, no path |
| `PUBLIC_API_URL` | The same origin plus `/api` for this Compose topology |
| `DATABASE_URL` | The approved PostgreSQL database connection secret |
| `JWT_SECRET_KEY` | A strong random secret of at least 32 characters |
| `GREENTRIP_DATA_VOLUME` | Explicit, stable named volume for existing or deliberately new private data |
| `CORS_ORIGINS` | Optional extra exact HTTPS frontend origins, comma-separated; never `*` |

Compose sets `APP_ENV=production`, `APP_DATA_DIR=/var/lib/greentrip`, `ASSISTANT_STORE_PATH=/var/lib/greentrip/assistant_sessions.db` and one worker. Outside Compose, configure these absolute persistent paths explicitly. Do not put secrets into build arguments or `VITE_*` variables.

Optional integrations: Google login needs matching backend `GOOGLE_CLIENT_ID` and build-time `VITE_GOOGLE_CLIENT_ID`, plus the chosen origin authorized in Google. SMTP is needed for email delivery flows. Gemini and Neo4j are needed only for their live features; without them, only the implemented fallback paths are available. Routing estimates must retain their fallback labels. Redis is bundled for caching; readiness does not require it. Experimental in-trip/community remains off by default.

Without Google client configuration, Google login is unavailable (503). Without SMTP credentials, do not rely on email-delivery flows for the demo; prepare authorized QA accounts separately. These optional settings are not readiness requirements.

## Frontend build versus runtime

Vite embeds `VITE_API_URL`, `VITE_API_BASE_URL` and `VITE_GOOGLE_CLIENT_ID` **at build time**. Changing container environment after building does not change an existing bundle: rebuild the frontend image when these public values change. Compose fixes both API variables to `/api`; the dev-only Vite proxy is not used in production. Standalone frontend builds may use an explicitly configured public HTTPS API base, with the corresponding backend CORS origins.

Production builds reject loopback/HTTP API bases. Development `vite dev` keeps its localhost proxy. Production user errors do not direct users to a developer's localhost.

## Private storage and backups

The named volume must retain both `assistant_sessions.db` and `assistant_sessions_trips.db`, including any SQLite journal files. A new volume inherits the image directory's ownership, UID/GID **10001:10001**. Verify permissions for an existing volume or bind mount before use; bootstrap fails if it cannot write.

Before moving existing files or changing a volume name/path: stop writes, back up both databases consistently, identify the existing files and restore them into the approved volume with the same names and correct ownership. Do not overwrite existing data, use `down -v`, or casually change `GREENTRIP_DATA_VOLUME`. Do not place SQLite on NFS or scale backend replicas/workers. Short concurrent writes serialize; long transactions can still exhaust the 15-second busy timeout. This has not been load-tested for public traffic.

## Health, readiness and database gate

- `/health`: liveness only.
- `/ready`: 200 only when PostgreSQL connection/PostGIS/selected core columns and both private schemas can be read; otherwise sanitized 503. It performs read-only probes, no migrations or seeds. Private write permissions are probed during startup, not by writing on every readiness request.
- The backend image healthcheck uses `/ready`; Caddy waits for healthy backend/frontend containers. These checks do not certify every constraint, migration or business workflow.
- Before demo, obtain the team schema baseline, inspect PostgreSQL catalog/migration history on isolated QA, resolve the `users.status` CHECK conflict with LOCKED/DISABLED and verify migration 021. Keep checksums for both 015 files. PostgreSQL needs the real UUID/PostGIS POI schema; the legacy 001 file alone is insufficient. Back up the approved database before any separately authorized migration.

## Operator steps (not executed by this task)

1. Resolve the PostgreSQL QA/schema blockers; run the required smoke tests on QA data.
2. Set the required environment values; confirm `DOMAIN`, `FRONTEND_URL` and `PUBLIC_API_URL` refer to the same origin/path arrangement.
3. Verify storage ownership, existing-data backup/restore and a stable local persistent volume. Keep backend ports private behind the proxy.
4. Where Docker is already installed, validate privately with `docker compose --env-file .env -f docker-compose.prod.yml config --quiet`. Do not publish resolved config containing secrets.
5. Only after approval, build/start the demo with the production Compose file. This task does not execute that step.
6. Check public `/health` and `/ready`, login using QA accounts, save/reload a trip and transport choice, restart without deleting volumes, and verify both private stores retain data.

Docker/Caddy/TLS, real PostgreSQL, public OAuth and browser smoke tests still require validation on the chosen deployment host. Do not treat source/unit checks as a deployed E2E PASS.

# terraform-nodejs-aws

Fullstack app: **NestJS 11** API (PostgreSQL 16, Redis 7, TypeORM, JWT with refresh-token rotation, Swagger)
· **React 19** web app (Vite, Tailwind CSS v4, Zustand)

## Quick start (local development)

Run these commands from `app/` with Node.js 22+ and Docker Compose.

```bash
# On a fresh clone, create local config files before running the commands below.
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

For a fresh clone, set the same local PostgreSQL password in `.env` (`POSTGRES_PASSWORD`) and
`backend/.env` (`DATABASE_URL`). Generate a JWT secret with `openssl rand -hex 32` and set it
in both files. If you want to seed example accounts, set their passwords in `backend/.env`.

```bash
# 1. Install dependencies
(cd backend && npm ci)
(cd frontend && npm ci)

# 2. Start PostgreSQL + Redis
docker compose -f docker-compose.dev.yml up -d --wait

# 3. Optionally create the schema and local example accounts
(cd backend && npm run migration:run && npm run seed)

# 4. Run the dev servers
./start-dev.sh        # Windows: start-dev.cmd
```

- API: http://localhost:3001/api · Swagger: http://localhost:3001/api/docs
- Web: http://localhost:3000

Seed account emails and passwords are in `backend/.env` (`SEED_*`). They were generated randomly by the scaffolder.

## Secrets and configuration

The scaffolder generated real secrets into the `.env` files: the root one for Docker Compose and one per app. These files are **gitignored**. The `.env.example` files hold placeholders and are safe to commit. When you deploy, set real values through your platform's secret manager.

## Database migrations

The schema is managed by TypeORM migrations in `backend/src/database/migrations`. Migrations run automatically when the API boots.

```bash
cd backend
# after changing an entity:
npm run migration:generate -- src/database/migrations/DescribeYourChange
npm run migration:run       # apply
npm run migration:revert    # undo the last one
```

For quick prototyping you can set `DB_SYNCHRONIZE=true` in `backend/.env` instead. Never use it in production.

## API contract → client types

The API publishes its OpenAPI spec at `/api/docs-json`. After changing a controller or DTO, keep the backend running and run:

```bash
./sync-types.sh       # Windows: sync-types.cmd
```

This regenerates `src/types/openapi.generated.d.ts` in each client. `src/types/api.ts` holds the friendly aliases (`User`, `AuthResponse`, …). The TypeScript compiler then flags any client code that no longer matches the API.

## Production with Docker

```bash
docker compose up --build -d --wait
```

This starts Postgres and Redis, which are internal and not published to the host, plus the API on port 3001.
It also starts nginx on port 3000, serving the web app and proxying `/api` to the API, so the browser is same-origin.
Swagger is disabled in production unless `SWAGGER_ENABLED=true`.

## Auth model

- `POST /api/auth/login` and `POST /api/auth/register` return a short-lived JWT access token plus an opaque refresh token. The database stores only the token's SHA-256 hash.
- `POST /api/auth/refresh` rotates the refresh token. Each refresh token is single-use. Presenting one that was already used revokes every session of that user, because it means the token leaked.
- `POST /api/auth/logout` with `{ refreshToken }` signs out that session. Without a body it signs out all sessions.
- Every route requires a JWT unless it is decorated with `@Public()`. Restrict routes by role with `@Roles('admin')`.
- Rate limits: 100 requests per minute per IP globally, and 10 per minute on login and register.

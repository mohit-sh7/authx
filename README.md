# AuthX

AuthX is a multi-tenant authentication backend. Each customer app is a "project" with its own users, sign-in methods, sessions and API keys. It is built with Node.js, Express 5, TypeScript, Prisma (PostgreSQL) and Redis.

## Features

- Project-scoped password login. A request identifies its project with the `x-project-key` header.
- Short-lived JWT access tokens and opaque refresh tokens tied to a session.
- Session management: list sessions and devices, revoke one session, or revoke all other sessions.
- Multi-factor authentication: email one-time codes and TOTP authenticator apps. MFA secrets are encrypted before they are stored.
- Passkeys through WebAuthn (registration and login), using `@simplewebauthn/server`.
- Organizations, projects, API keys and an audit log.
- Redis-backed rate limiting on sensitive routes.
- Zod request validation and a typed API error format.

## Stack

| Part | Technology |
| --- | --- |
| Runtime | Node.js 20, TypeScript |
| Web framework | Express 5 |
| Database | PostgreSQL 16 through Prisma |
| Cache and rate limits | Redis 7 through ioredis |
| Passkeys | @simplewebauthn/server |
| TOTP | otplib |
| Email | Nodemailer (SMTP) |
| Tests | Vitest and Supertest |

## Quick start

You need Node.js 20 and Docker.

1. Start PostgreSQL and Redis:

```bash
docker compose up -d postgres redis
```

2. Create a `.env` file in the project root (see the table below). For local development:

```bash
DATABASE_URL=postgresql://authx:authx@localhost:5432/authx
REDIS_URL=redis://localhost:6379
JWT_ACCESS_SECRET=change-me
JWT_REFRESH_SECRET=change-me-too
MFA_ENCRYPTION_KEY=<output of: openssl rand -base64 32>
WEBAUTHN_RP_ID=localhost
WEBAUTHN_ORIGIN=http://localhost:3000
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your-user
SMTP_PASS=your-password
SMTP_FROM=no-reply@example.com
```

3. Install dependencies, apply the database schema and start the server:

```bash
npm install
npm run prisma:migrate
npm run dev
```

The server listens on port 3000 unless `PORT` is set.

### Running everything in Docker

`docker compose up --build` also builds and starts the app container. Inside that container the database and Redis hosts are `postgres` and `redis`, so set `DATABASE_URL=postgresql://authx:authx@postgres:5432/authx` and `REDIS_URL=redis://redis:6379` in `.env`. The image does not run migrations, so apply the schema first with the steps above.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_URL` | Yes | Redis connection string |
| `JWT_ACCESS_SECRET` | Yes | Secret used to sign access tokens |
| `JWT_REFRESH_SECRET` | Yes | Secret reserved for refresh token configuration |
| `MFA_ENCRYPTION_KEY` | Yes | 32-byte base64 key used to encrypt MFA secrets |
| `WEBAUTHN_RP_ID` | Yes | Relying party ID, usually your domain |
| `WEBAUTHN_ORIGIN` | Yes | Browser origin allowed to use passkeys |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Yes | SMTP settings for email codes |
| `ACCESS_TOKEN_TTL` | No | Access token lifetime, default `15m` |
| `REFRESH_TOKEN_TTL` | No | Refresh token lifetime, default `30d` |
| `WEBAUTHN_RP_NAME` | No | Display name shown in passkey prompts, default `AuthX` |
| `PORT` | No | HTTP port |

The server stops at startup with a clear error if a required variable is missing.

## API overview

All routes are under `/v1`, except the health check at `/`.

| Prefix | What it does |
| --- | --- |
| `POST /v1/auth/login` | Project-scoped password login. Needs the `x-project-key` header. |
| `/v1/users` | User routes |
| `/v1/projects` | Project routes |
| `/v1/orgs` | Organization routes |
| `POST /v1/mfa/email/send`, `POST /v1/mfa/email/verify` | Email one-time code MFA |
| `POST /v1/mfa/totp/setup`, `POST /v1/mfa/totp/verify` | TOTP authenticator setup and verification |
| `POST /v1/mfa/disable` | Turn MFA off (requires a verified MFA session) |
| `GET /v1/sessions`, `GET /v1/sessions/devices` | List sessions and devices |
| `DELETE /v1/sessions/:sessionId`, `DELETE /v1/sessions` | Revoke one session, or all other sessions (MFA required) |
| `/v1/webauthn/register/*`, `/v1/webauthn/login/*` | Passkey registration and login (options and verify steps) |
| `/v1/api-keys` | API key routes |
| `/v1/audit` | Audit log routes |

The full request and error formats are in [`docs/api-contract.md`](docs/api-contract.md) and [`docs/api-errors.md`](docs/api-errors.md).

## Tokens and sessions

A successful login creates a session and returns two tokens.

- **Access token:** a JWT carrying the user ID (`sub`), `sessionId`, `projectId` and an `mfaVerified` flag. It expires after 15 minutes by default.
- **Refresh token:** a random opaque string in the form `<sessionId>.<random>`. It is not a JWT.

Because every access token names a session, revoking a session cuts off that device.

## Documentation

The `docs` folder holds the design notes:

- [`token-strategy.md`](docs/token-strategy.md): the intended v1 token and session design
- [`api-contract.md`](docs/api-contract.md): request and response shapes
- [`api-errors.md`](docs/api-errors.md): error codes
- [`schema-invariants.md`](docs/schema-invariants.md): rules the database schema must keep
- [`schema-change-rules.md`](docs/schema-change-rules.md): how schema changes are made

## Tests

```bash
npx vitest
```

## Status

AuthX is an early-stage project. Test coverage is minimal at the moment, and the current tests mostly check that protected routes reject unauthenticated requests. `docs/token-strategy.md` describes the target v1 design, which specifies RS256 signing. The current code signs access tokens with a shared secret (HMAC), so treat the code as the source of truth until the two are aligned.

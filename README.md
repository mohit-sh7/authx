# AuthX Backend

Multi-tenant **Authentication & Authorization-as-a-Service** backend built with **Express 5**, **TypeScript**, **Prisma (SQLite)**, and **Redis**.

AuthX separates the **Platform Control Plane** (for developers managing projects, branding, providers, API keys, webhooks, and audit logs) from the **Tenant / SDK Data Plane** (for end-users signing into customer applications via Email/Password, Magic Link, Passkeys/WebAuthn, Google/GitHub OAuth, and MFA).

---

## Architecture Overview

```mermaid
flowchart TB
  subgraph Clients["Clients"]
    Console["AuthX Platform Console\n(React + Vite)"]
    CustomerApp["Customer App / Hosted Login\n(/u/:projectId/login)"]
  end

  subgraph API["AuthX Express 5 API (:3000)"]
    SecHeaders["Security Headers + CORS + JSON 404"]
    RateLimit["Atomic Redis Fixed-Window Rate Limiter"]

    subgraph Platform["Platform Plane (/v1/platform/auth, /v1/projects, /v1/orgs, ...)"]
      PAuth["Platform Auth\nJWT + Passkeys + Google/GitHub OAuth"]
      ProjCfg["Project Config\nProviders + UI Theme + Key Rotation"]
      Mgmt["Users, Orgs, API Keys, Webhooks, Audit CSV"]
    end

    subgraph Tenant["Tenant / SDK Plane (/v1/auth, /v1/webauthn, /v1/mfa, /v1/devices)"]
      TAuth["Tenant Auth\nPassword + Magic Link + Password Reset"]
      TOAuth["Per-Project OAuth\nGoogle & GitHub"]
      MFA["MFA Step-Up\nTOTP + Email OTP"]
      WebAuthn["Passkeys\n@simplewebauthn/server"]
    end
  end

  subgraph Storage["Data & Infrastructure"]
    DB[("Prisma / SQLite\nauthx.db")]
    Redis[("Redis 7\nSessions, Refresh Tokens, OTP, Rate Limits, OAuth State")]
    SMTP["SMTP / Dev Mailer"]
    ExternalOAuth["Google & GitHub OAuth"]
  end

  Console --> SecHeaders
  CustomerApp --> SecHeaders
  SecHeaders --> RateLimit
  RateLimit --> Platform
  RateLimit --> Tenant

  Platform --> DB
  Platform --> Redis
  Tenant --> DB
  Tenant --> Redis
  PAuth <--> ExternalOAuth
  TOAuth <--> ExternalOAuth
  TAuth --> SMTP
  MFA --> SMTP
```

---

## Per-Project Provider & UI Customization Flow

Customers configure which auth providers (`password`, `magicLink`, `passkeys`, `google`, `github`) and UI styling (`theme`, `layout`, `primaryColor`) their app uses. The backend enforces disabled providers (`403 PROVIDER_DISABLED`) and encrypts per-project OAuth secrets at rest with **AES-256-GCM**.

```mermaid
sequenceDiagram
  autonumber
  actor Dev as Developer (Console)
  actor EndUser as End User (Customer App)
  participant API as AuthX Backend
  participant DB as Prisma DB
  participant OAuth as Google / GitHub

  Dev->>API: PATCH /v1/projects/:id/config (Bearer JWT)
  Note over API,DB: Encrypts OAuth clientSecret with AES-256-GCM
  API->>DB: Save authConfig + uiConfig
  API-->>Dev: 200 PROJECT_CONFIG_UPDATED

  EndUser->>API: GET /v1/projects/:id/config (x-project-key)
  API-->>EndUser: { providers (no secrets), mfa, ui }

  alt Google / GitHub OAuth
    EndUser->>API: GET /v1/auth/oauth/:provider?projectId=...
    API-->>EndUser: 302 Redirect + Redis CSRF state
    EndUser->>OAuth: Authorize
    OAuth-->>API: GET /v1/auth/oauth/:provider/callback?code&state
    API->>DB: Upsert User + AuthMethod + Session
    API-->>EndUser: 302 Redirect to allowedOrigin?accessToken=...
  else Password + MFA Step-Up
    EndUser->>API: POST /v1/auth/login (x-project-key)
    API-->>EndUser: accessToken (mfaVerified: false, mfaRequired)
    EndUser->>API: POST /v1/mfa/totp/verify (Bearer accessToken)
    API-->>EndUser: Upgraded accessToken (mfaVerified: true)
  end
```

---

## Security Controls

| Control | Implementation |
| --- | --- |
| **Password Hashing** | `argon2id` (with legacy `bcrypt` verification compatibility) |
| **Secret Encryption** | `AES-256-GCM` (`enc:v1:...`) for TOTP secrets, webhook secrets, and per-project OAuth client secrets |
| **Token Strategy** | 15-min JWT access tokens + 30-day rotating refresh tokens (`HttpOnly`, `SameSite=Lax`, Redis-backed) |
| **Rate Limiting** | Atomic Redis Lua fixed-window limiter with `X-RateLimit-*` & `Retry-After` headers |
| **CSRF / Redirect Safety** | Redis-backed single-use `state` tokens; `redirectUri` validated against project `allowedOrigins` |
| **Webhook Integrity** | HMAC-SHA256 `x-authx-signature` + SSRF private-IP/metadata blocking + exponential backoff retries |
| **HTTP Hardening** | `x-powered-by` disabled, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` |
| **Audit Export** | CSV formula-injection neutralization + `audit_logs` queryable by event, user, date range, and search |

---

## API Endpoint Reference

### Public & Health
- `GET /health` — Liveness probe
- `GET /ready` — Readiness probe (Database + Redis)

### Platform Control Plane (`/v1/platform/auth`, `/v1/projects`, `/v1/orgs`, `/v1/users`, `/v1/sessions`, `/v1/api-keys`, `/v1/audit`)
- `POST /v1/platform/auth/register` · `POST /v1/platform/auth/login` · `POST /v1/platform/auth/refresh` · `POST /v1/platform/auth/logout`
- `GET /v1/platform/auth/me` · `DELETE /v1/platform/auth/me`
- `GET /v1/platform/auth/google` · `GET /v1/platform/auth/google/callback`
- `GET /v1/platform/auth/github` · `GET /v1/platform/auth/github/callback`
- `POST /v1/platform/auth/passkey/register/options` · `verify` · `login/options` · `verify`
- `GET /v1/projects` · `POST /v1/projects` · `PATCH /v1/projects/:id` · `PATCH /v1/projects/:id/config` · `POST /v1/projects/:id/rotate-secret` · `DELETE /v1/projects/:id`
- `GET /v1/projects/:projectId/webhooks` · `POST` · `DELETE /:webhookId` · `POST /:webhookId/test`
- `POST /v1/orgs` · `GET /v1/orgs` · `GET /v1/orgs/:orgId` · `GET /:orgId/members` · `DELETE /:orgId/members/:memberId` · `POST /:orgId/invite` · `GET /:orgId/api-keys`
- `POST /v1/api-keys` · `GET /v1/api-keys` · `DELETE /v1/api-keys/:keyId`
- `GET /v1/audit` · `GET /v1/audit/export`

### Tenant / SDK Plane (`x-project-key` required except OAuth browser redirects)
- `GET /v1/projects/:projectId/config` — Public provider & UI config
- `POST /v1/auth/register` · `POST /v1/auth/login` · `POST /v1/auth/refresh` · `POST /v1/auth/logout` · `GET /v1/auth/me`
- `POST /v1/auth/password-reset/request` · `POST /v1/auth/password-reset/confirm`
- `POST /v1/auth/magic-link/request` · `POST /v1/auth/magic-link/verify`
- `POST /v1/auth/invites/accept`
- `GET /v1/auth/oauth/:provider` (`google` | `github`) · `GET /v1/auth/oauth/:provider/callback`
- `POST /v1/webauthn/register/options` · `verify` · `login/options` · `verify`
- `POST /v1/mfa/totp/setup` · `verify` · `POST /v1/mfa/email/send` · `verify` · `POST /v1/mfa/disable`
- `GET /v1/devices`

---

## Local Development

```bash
cp .env.example .env
npm install
npx prisma generate
npx prisma db push
npm run dev
```

Verify typecheck, build, and tests:

```bash
npm run typecheck
npm run build
npm test
```

Or run with Docker:

```bash
docker compose up -d --build
```

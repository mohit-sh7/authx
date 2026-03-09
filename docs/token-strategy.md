# 🔐 AuthX Token & Session Strategy (v1 — FROZEN)

> This document defines the **final, immutable token and session behavior** for AuthX v1.
> Once frozen, these rules **must not change** without a major version (v2).

---

## 🎯 Goals

By freezing this document, AuthX guarantees:

- One access token strategy
- One refresh token strategy
- One session lifecycle
- Predictable logout, rotation, and revocation
- Compatibility with:
  - browser apps
  - mobile apps
  - backend services
  - organization API keys

---

## 1️⃣ Token Types (ONLY TWO)

AuthX uses **exactly two token types**.

### 🔑 Access Token
- Format: JWT (RS256)
- Stateless
- Short-lived
- Sent on every authenticated request

### 🔁 Refresh Token
- Format: Opaque random string
- Long-lived
- Stored server-side (hashed)
- Used only to mint new access tokens

🚫 No session token  
🚫 No third token  
🚫 No sliding expiration hacks  

---

## 2️⃣ Access Token — FINAL DESIGN (FROZEN)

### Type
JWT signed with **RS256**

### TTL
**15 minutes**

### Rationale
- Limits blast radius if leaked
- Forces refresh flow
- Allows near-instant revocation via session status

---

### JWT Payload (EXACT)

```json
{
  "iss": "authx",
  "sub": "user_id",
  "projectId": "project_id",
  "sessionId": "session_id",
  "orgId": "org_id | null",
  "iat": 1700000000,
  "exp": 1700000900
}

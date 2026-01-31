# 🔐 AuthX API Contract (v1 — FROZEN)

> This document defines the **official API contract** for AuthX v1.
> Once frozen, endpoint paths, methods, request/response shapes, and semantics **MUST NOT CHANGE**.

---

## 🌐 Base URL

https://api.authx.dev


---

## 🔑 Authentication Methods

AuthX supports **exactly four** authentication mechanisms:

| Method | Usage |
|------|------|
| Project Public Key | Client-side authentication |
| Project Secret Key | Server-side authentication |
| Org Service Key | Backend-to-backend calls |
| User Session (JWT) | Authenticated users |

---

## 🧩 Standard Headers

### Client Requests
Authorization: Bearer <ACCESS_TOKEN>
X-Project-Key: pk_live_xxx



### Server Requests
Authorization: Bearer <ACCESS_TOKEN>
X-Project-Secret: sk_live_xxx



### Org Service Requests
X-Org-Service-Key: osk_live_xxx



# 1️⃣ AUTH — USER FLOWS

## POST `/auth/login`

Authenticate a user and create a new session.

### Request
```json
{
  "identifier": "email or username",
  "credential": "password | otp | magic_link",
  "device": {
    "userAgent": "string",
    "ip": "string"
  }
}

{
  "accessToken": "jwt",
  "expiresIn": 900,
  "user": {
    "id": "user_id",
    "projectId": "project_id"
  }
}

🔒 Refresh token is set via HTTP-only cookie.

POST /auth/refresh
Rotate refresh token and issue a new access token.

Request
Cookie: refresh_token


{
  "accessToken": "jwt",
  "expiresIn": 900
}


POST /auth/logout
Revoke the current session.

Auth
User access token required
{
  "success": true
}

POST /auth/logout-all
Revoke all sessions for the authenticated user.

{
  "success": true
}



2️⃣ SESSIONS
GET /sessions
List all active sessions for the current user.

{
  "sessions": [
    {
      "id": "session_id",
      "ip": "string",
      "userAgent": "string",
      "createdAt": "iso_timestamp",
      "expiresAt": "iso_timestamp"
    }
  ]
}



DELETE /sessions/:id
Revoke a specific session.

{
  "success": true
}


3️⃣ ORGANIZATIONS (B2B)
POST /orgs
Create a new organization.

{
  "name": "Acme Inc"
}


POST /orgs/:orgId/invite
Invite a user to an organization.


{
  "email": "user@example.com",
  "role": "admin | member"
}
GET /orgs/:orgId/members
List members of an organization.


{
  "members": [
    {
      "userId": "user_id",
      "role": "admin | member",
      "joinedAt": "iso_timestamp"
    }
  ]
}


4️⃣ PROJECTS (ADMIN)
POST /projects
Create a new project.
{
  "id": "project_id",
  "name": "Project Name"
}


POST /projects/:id/keys
Rotate project API keys.
{
  "publicKey": "pk_live_xxx",
  "secretKey": "sk_live_xxx"
}



5️⃣ API KEYS
POST /apikeys
Create an API key.

{
  "type": "ORG_SERVICE | PROJECT_PUBLIC",
  "orgId": "optional"
}

{
  "id": "apikey_id",
  "prefix": "ak_live",
  "type": "ORG_SERVICE | PROJECT_PUBLIC"
}



DELETE /apikeys/:id
Revoke an API key.


{
  "success": true
}




6️⃣ AUDIT LOGS
GET /audit
List audit events.

{
  "events": [
    {
      "id": "event_id",
      "event": "USER_LOGIN",
      "userId": "user_id",
      "metadata": {},
      "createdAt": "iso_timestamp"
    }
  ]
}
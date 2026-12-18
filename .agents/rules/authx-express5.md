---
description: AuthX Express 5 + Prisma identity rules for SentinelMCP
globs: "src/**, prisma/**"
---
- AuthX issues 15-minute JWTs containing `sub`, `sessionId`, `projectId`, `tenant_id`, and `role` (`viewer | analyst | approver | admin`).
- Always preserve live JIT re-verification at `POST /v1/sentinel/verify-jit` and `POST /v1/auth/verify-jit` for HITL resume.
- Never trust cached roles across an interrupt pause; always fail closed (`403`) on revoked role or tenant mismatch.

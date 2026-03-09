# 🚨 AuthX API Error Contract (v1 — FROZEN)

> This document defines the **final, immutable error contract** for all AuthX APIs.
> Once frozen, error codes, shapes, and semantics **must not change** in v1.

---

## 🎯 Goals

This contract guarantees:

- Predictable error handling for frontend & SDKs
- Stable error codes across versions
- Safe programmatic branching (no string matching)
- Clear distinction between:
  - auth errors
  - validation errors
  - system errors

---

## 🔢 Universal Error Response Shape (MANDATORY)

All API errors **MUST** follow this shape:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable message",
    "requestId": "req_abc123",
    "details": {}
  }
}

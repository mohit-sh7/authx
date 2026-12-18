# SentinelMCP + AuthX Workspace Invariants

- **Python Execution**: Always run Python tools via `uv run` (`uv run pytest`, `uv run ruff check .`, `uv run uvicorn`, `uv run deepeval test run`). Never invoke bare system `python` or `pytest`.
- **AuthX Integration**: AuthX (`src/`) issues 15-minute JWTs with `tenant_id` and `role` (`viewer | analyst | approver | admin`) and exposes `POST /v1/sentinel/verify-jit` for live HITL resume verification.
- **Tenant Isolation**: Never expose `tenant_id` as an LLM tool argument. Always bind `WHERE tenant_id = JWT.tenant_id` in parameterized SQL CTEs.
- **Pre-Storage PII Redaction**: Microsoft Presidio redacts emails, card numbers, phone numbers, and national IDs before embedding generation and PostgreSQL storage.
- **Audit Immutability**: `compliance_audit_log` is append-only, enforced by a PostgreSQL `BEFORE UPDATE OR DELETE` trigger raising `SQLSTATE 42501`.

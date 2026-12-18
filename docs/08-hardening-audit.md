# SentinelMCP Hardening Audit (Weeks 1–3)

Read-only code & test audit against production hardening criteria. No code or thresholds were modified during this audit.

## Phase 1: 24-Point Hardening Audit

| # | Check | Status | Evidence (file:line) | Fix size |
|---|-------|--------|----------------------|----------|
| **A. SEMANTIC CACHE** | | | | |
| 1 | Only policy-only answers (`search_policy_kb`) cached; no txn/customer/amount data cached | **WRONG** | `apps/api/main.py:188-250` caches `/v1/chat/stream` `body.message` regardless of whether `get_transaction_details` or refund/amount context was used | M |
| 2 | Cache key includes `tenant_id + role_scope + config_hash + deterministic entity fingerprint` | **PARTIAL** | `apps/api/finops.py:42-77` keys by `tenant_id`, `role_scope`, `config_hash` only; no entity fingerprint (IDs, amounts, currencies) | M |
| 3 | Negative test: `"refund txn 1042 $50"` never hits cache for `"txn 1043 $500"` | **MISSING** | `tests_py/test_week3_sentinel.py:46-95` tests config hash & tenant isolation only; no entity-fingerprint negative test | S |
| 4 | Cache in Postgres `semantic_cache` only; Redis only for rate limits / ARQ | **OK** | `apps/api/finops.py:61,119` uses `semantic_cache`; `src/shared/rate-limit/` & `services/ingestion_worker/worker.py:109` use Redis | — |
| **B. IDEMPOTENCY AND `edit_amount`** | | | | |
| 5 | `idempotency_key` is hash of `(thread_id, checkpoint_id, tool_name, canonical_json(final_args), approver_decision_id)` | **WRONG** | `services/orchestrator/graph.py:130` uses `f"{state['thread_id']}:issue_refund:{txn_id}"`; ignores `checkpoint_id`, `final_args`, `approver_decision_id` | M |
| 6 | `edit_amount` produces a NEW key bound to edited args and marks original pending action superseded | **WRONG** | `services/orchestrator/graph.py:239-240` mutates `args["amount"]` in place while reusing the pre-pause `idempotency_key`; no superseded status | M |
| 7 | Tests: parallel resume, resume-after-edit, replay-after-restart asserting 1 refund row | **MISSING** | `tests_py/test_week2_sentinel.py:173-209` mocks `_call_mcp_tool` & `httpx`; no parallel resume, edit_amount key, or DB replay test | M |
| **C. AUTH AND TOKENS** | | | | |
| 8 | MCP servers receive gateway-minted audience-scoped token (`<=60s`, `tenant_id`, `role`, `actor_id`, `jti`, `aud`), not raw user JWT | **WRONG** | `services/orchestrator/graph.py:155,271` forwards raw `actor_jwt` & `approver_jwt` to `ledger_mcp` / `actions_mcp`; `mcp_servers/common.py:88` uses `decode_authx_jwt` without `aud` or `jti` check | M |
| 9 | `reverify_auth_and_execute` calls live AuthX revocation check (`jti` denylist / introspection), fails closed on timeout (`<50ms` p95) | **PARTIAL** | `services/orchestrator/graph.py:251-265` calls `POST /v1/sentinel/verify-jit` (`src/services/sentinelAuth.service.ts:86-152`) with `5.0s` timeout (`>50ms`), checks session/membership in DB, but no `jti` Redis denylist | M |
| 10 | `approver_jwt` stripped before `tool_args_redacted` is written | **PARTIAL** | `services/orchestrator/graph.py:287` calls `args_redacted.pop("approver_jwt", None)`, but only strips top-level key (no recursive nested/header scrubbing) | S |
| **D. AUDIT LOG** | | | | |
| 11 | Hash chain (`prev_hash`, `row_hash`), app DB role lacks `UPDATE/DELETE/TRUNCATE/DDL`, chain-verification job & tamper test with trigger disabled | **MISSING** | `infra/migrations/001_sentinel_schema.sql:90-120` has append-only trigger (`SQLSTATE 42501`), but no `prev_hash`/`row_hash`, no restricted app writer role, no chain-verify job/test | L |
| 12 | Compliance wording says `"supports auditability"` (not `"satisfies EU AI Act / GDPR / DIFC"`) + non-legal-advice note | **MISSING** | `README.md:1-141` does not cover SentinelMCP compliance wording; no non-legal-advice disclaimer found in `docs/` | S |
| **E. PII** | | | | |
| 13 | PII redaction applied at LLM boundary (customer notes, ledger fields, tool outputs) and Langfuse traces, not just ingestion | **WRONG** | `services/ingestion_worker/pii_redactor.py:40` runs at ingestion only; `mcp_servers/ledger_mcp/server.py:55` wraps raw `customer_notes` without redacting PII; `apps/api/telemetry.py` has no PII scrubber | M |
| 14 | Custom Presidio recognizers for Arabic + recall test per recognizer; or mark AR/DE Stretch & remove claims | **MISSING** | `services/ingestion_worker/pii_redactor.py:61` only invokes Presidio when `language == "en"`; no Arabic/German recognizers or per-recognizer recall tests exist | S |
| **F. EVAL GATES** | | | | |
| 15 | List gates, dataset sizes, rule-based vs. LLM-judged; flag `<20` cases or unpinned LLM judges | **PARTIAL** | `evals/run_rag_evals.py:14-17` (25 EN, 15 BI `<20` flagged, 10 Abstention `<20` flagged) & `evals/run_agent_evals.py:16-17` (10 Agentic `<20` flagged) are all rule-based; no LLM judge (`deepeval`) pinned at `temp=0` yet | M |
| 16 | Thresholds derived from documented baseline run; report actual scores & Wilson 95% CIs | **MISSING** | No documented baseline derivation in `evals/`; current observed synthetic scores are all `1.0` (EN `n=25` CI `[0.867, 1.000]`, BI `n=15` CI `[0.796, 1.000]`, Abs `n=10` CI `[0.722, 1.000]`, Sec `n=10` CI `[0.722, 1.000]`) | M |
| 17 | `CODEOWNERS` preventing threshold edits in same PR as code; fast PR gate (`<5 min`) vs. nightly full suite | **MISSING** | `CODEOWNERS` / `.github/CODEOWNERS` not found; `.github/workflows/ci-evals.yml:1-31` has a single job with no nightly split | S |
| **G. RETRIEVAL** | | | | |
| 18 | Abstention threshold calibrated on held-out set (target precision stated) vs. arbitrary constant | **WRONG** | `services/rag_engine/retriever.py:172` & `evals/run_rag_evals.py:22` hardcode `abstention_threshold: float = 0.25` with no held-out calibration or target precision | M |
| 19 | Reranker has timeout with fallback to RRF-only; measured latency per 20 candidates recorded | **MISSING** | `services/rag_engine/retriever.py:115-166` has no timeout/fallback to RRF-only and no latency benchmark recorded | S |
| 20 | Embedding model named and matched to `vector(1024)`; re-embedding migration path documented | **WRONG** | `infra/migrations/001_sentinel_schema.sql:18,39` defines `vector(1024)`, but `services/ingestion_worker/chunker.py:72` uses SHA-256 `deterministic_embedding` stub; no real model named or re-embedding runbook | M |
| **H. CONSISTENCY AND VERIFIABILITY** | | | | |
| 21 | Contradictions between `README.md`, `docs/`, `AGENTS.md`, `.agents/rules/`, `docker-compose.yml`, and tree | **PARTIAL** | `README.md` only documents AuthX (no SentinelMCP services); `.agents/rules/langgraph-hitl.md` & `AGENTS.md` are aligned with `mcp_servers/` & `services/`, but `pyproject.toml` lacks `deepeval` & `langfuse` pins | S |
| 22 | External version pins & references verified against PyPI / npm / GitHub / official docs | **PARTIAL** | Verified via web search (see Verification Table below); `langfuse` & `deepeval` missing from `pyproject.toml`, `uv.lock` not found, `langchain.mcp.MCPAdapter` module path corrected | S |
| **I. OPS AND COST** | | | | |
| 23 | SLOs (p95 per endpoint), rate-limit numbers, cost per 1,000 queries, secrets handling & rollback runbook documented | **MISSING** | Not found in `docs/` or `README.md` (`src/shared/rate-limit/` has AuthX rate limiting only) | S |
| 24 | Threat-model table (indirect injection, tool poisoning, cross-tenant leakage, replay, token theft) mapped to tests | **MISSING** | Not found in `docs/` or `README.md` | S |

---

### Check 22: External Pin & Reference Verification Table

| Item | Claimed | Verified | Source URL | Status |
|------|---------|----------|------------|--------|
| `mcp>=2.2.0` | `>=2.2.0` (verified `2.3.0`) | PyPI latest `2.3.0` (`2.x` series) | [pypi.org/project/mcp](https://pypi.org/project/mcp/) | **VERIFIED** |
| MCP Spec Revision `2026-07-28` | Stateless Streamable HTTP `2026-07-28` | Released July 28, 2026 (stateless core) | [modelcontextprotocol.io](https://modelcontextprotocol.io/) | **VERIFIED** |
| `SEP-2243` | `Mcp-Method` & `Mcp-Name` headers | HTTP Header Standardization for Streamable HTTP | [modelcontextprotocol.io](https://modelcontextprotocol.io/) | **VERIFIED** |
| `CVE-2026-59951` | Patched in `mcp>=2.2.0` | Medium-severity memory growth fixed in `1.30.0` / `2.2.0` | [cve.org](https://www.cve.org/) | **VERIFIED** |
| `langchain.mcp.MCPAdapter` | Python `langchain.mcp.MCPAdapter` | Official LangChain MCP adapters are `langchain-mcp-adapters` (Py) / `@langchain/mcp-adapters` (JS); repo uses direct `httpx` JSON-RPC | [docs.langchain.com](https://docs.langchain.com/) | **CORRECTED** |
| `@cruxet/mcp-audit` | `npx @cruxet/mcp-audit` static linter | Open-source offline MCP config security linter | [cruxet.com](https://cruxet.com/) | **VERIFIED** |
| `langgraph` | `>=1.2.12` (verified `1.3.4`) | Latest `1.3.3` on GitHub/PyPI (`>=1.2.12` valid) | [github.com/langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) | **VERIFIED** |
| `langfuse` | `>=5.0.0` | Latest `v5.3.0` on PyPI; missing from `pyproject.toml` | [pypi.org/project/langfuse](https://pypi.org/project/langfuse/) | **CORRECTED** |
| `deepeval` | `>=4.3.3` (verified `4.3.7`) | Latest `4.3.7` on PyPI; missing from `pyproject.toml` | [pypi.org/project/deepeval](https://pypi.org/project/deepeval/) | **CORRECTED** |

---

## Phase 2: Risk-Ordered Patch Plan (Week 4 Budget)

Remaining capacity: **1 week (~24–28 engineering hours)**. Items exceeding Week 4 are explicitly deferred to **Stretch / Future Work**.

### P0 — Money & Security (Must-Fix Before Week 4 UI)

1. **P0-1: Deterministic `idempotency_key` + `edit_amount` Superseded State (Checks 5, 6, 7)** — *3.5h*
   - **Files**: `services/orchestrator/graph.py`, `infra/migrations/002_actions_idempotency.sql`, `tests_py/test_week2_sentinel.py`
   - **Change**: Compute `idempotency_key = sha256(thread_id, checkpoint_id, tool_name, canonical_json(final_args), approver_decision_id)`. On `edit_amount`, mark prior pending key `SUPERSEDED` and mint a new key for edited args. Add parallel resume, resume-after-edit, and replay-after-restart tests asserting 1 refund row.
   - **Rollback**: Revert migration/PR; `idempotency_records` remains backwards-compatible.

2. **P0-2: Gateway-Minted Audience-Scoped MCP Tokens (Check 8)** — *3.0h*
   - **Files**: `apps/api/authx_middleware.py`, `services/orchestrator/graph.py`, `mcp_servers/common.py`, `tests_py/test_week2_sentinel.py`
   - **Change**: Stop forwarding raw user JWTs to MCP servers. Mint short-lived (`<=60s`) gateway JWT with `aud` (`ledger_mcp` / `actions_mcp`), `jti`, `actor_id`, `tenant_id`, `role`; validate `aud`, `exp`, `jti`, and signature in `mcp_servers/common.py`.
   - **Rollback**: Toggle env flag `MCP_SCOPED_TOKEN_ENABLED=false` if needed during rollout.

3. **P0-3: Live AuthX `jti` Revocation Denylist + `<50ms` Fail-Closed Timeout (Checks 9, 10)** — *2.5h*
   - **Files**: `src/services/sentinelAuth.service.ts`, `src/modules/auth/auth.service.ts` (logout revokes `jti` in Redis), `services/orchestrator/graph.py`, `tests/sentinelAuth.test.ts`
   - **Change**: Add `jti` claim to AuthX JWTs, record revoked `jti`s in Redis on logout/role-change, enforce `timeout=0.05` (50ms) fail-closed in `reverify_auth_and_execute`, and recursively strip `approver_jwt` / `Authorization` before writing `tool_args_redacted`.
   - **Rollback**: Revert `jti` check while retaining session/membership DB check.

4. **P0-4: Policy-Only Semantic Cache + Entity Fingerprinting (Checks 1, 2, 3)** — *2.5h*
   - **Files**: `apps/api/main.py`, `apps/api/finops.py`, `tests_py/test_week3_sentinel.py`
   - **Change**: Restrict `SemanticCacheStore` strictly to policy-only `search_policy_kb` responses (bypass cache whenever txn/customer/amount entities or write intents are present) and include a deterministic entity fingerprint in the cache key. Add negative test: `"refund txn 1042 $50"` never hits `"txn 1043 $500"`.
   - **Rollback**: Disable cache lookup via `SEMANTIC_CACHE_ENABLED=false`.

5. **P0-5: Tamper-Evident Audit Hash Chain + Least-Privilege App Role (Check 11)** — *3.0h*
   - **Files**: `infra/migrations/003_audit_hash_chain.sql`, `services/orchestrator/graph.py`, `scripts/verify_audit_chain.py`, `tests_py/test_week2_sentinel.py`
   - **Change**: Add `prev_hash` and `row_hash` (SHA-256 over canonical fields + `prev_hash`) to `compliance_audit_log`, provision `sentinel_app` DB role without `UPDATE/DELETE/TRUNCATE/DDL`, add `verify_audit_chain.py` + test proving tampering is detected even with trigger disabled.
   - **Rollback**: Drop new columns/role if rolling back schema `003`.

### P1 — Credibility & Verification

6. **P1-1: LLM-Boundary PII Scrubbing + Langfuse Scrubber (Check 13)** — *2.0h*
   - **Files**: `mcp_servers/ledger_mcp/server.py`, `apps/api/telemetry.py`, `tests_py/test_week2_sentinel.py`
   - **Change**: Run `PiiRedactor` on `customer_notes` and tool outputs before returning to LLM, and scrub PII before sending spans to Langfuse.
   - **Rollback**: Revert helper call in `ledger_mcp` / `telemetry.py`.

7. **P1-2: Pin `langfuse>=5.0.0` & `deepeval>=4.3.3`, `CODEOWNERS`, Fast vs. Nightly CI Split (Checks 15, 16, 17, 21, 22)** — *2.5h*
   - **Files**: `pyproject.toml`, `.github/CODEOWNERS`, `.github/workflows/ci-evals.yml`, `evals/README.md`
   - **Change**: Add `langfuse>=5.0.0` and `deepeval>=4.3.3` to `pyproject.toml`, add `CODEOWNERS` protecting `evals/`, split fast deterministic PR gate (`<5 min`) from nightly full suite, and document baseline scores + Wilson 95% CIs.
   - **Rollback**: Revert workflow/pyproject changes.

8. **P1-3: Reranker Timeout + RRF Fallback & Held-Out Abstention Calibration (Checks 18, 19, 20)** — *2.5h*
   - **Files**: `services/rag_engine/retriever.py`, `docs/08-hardening-audit.md` / `evals/calibrate_abstention.py`, `tests_py/test_week1_sentinel.py`
   - **Change**: Add `reranker_timeout_ms` with deterministic fallback to RRF-only, record latency per 20 candidates, calibrate `abstention_threshold` on held-out set with target precision, and document embedding model (`bge-m3` / `text-embedding-3-large` at `vector(1024)`) + re-embedding migration path.
   - **Rollback**: Restore default `0.25` threshold constant.

### P2 — Polish & Week 4 Scope Cut

9. **P2-1: Ops, SLOs, Threat Model, Compliance Disclaimer & `README.md` Sync (Checks 12, 23, 24)** — *2.0h*
   - **Files**: `README.md`, `docs/09-ops-and-threat-model.md`
   - **Change**: Add non-legal-advice `"supports auditability"` wording, endpoint p95 SLOs, rate limits, cost/1k queries, secrets/rollback runbook, and 5-threat matrix mapped to tests.

**Total Estimated Hardening Time**: **23.5 hours** (fits inside Week 4 alongside the trimmed Week 4 deliverables).

---

### Week 4 Scope Cut
- **In Scope (Week 4)**:
  - Minimal React 19 + Vite 6 + Tailwind UI (`apps/web/`): SSE Chat + clickable `[doc_id, p.N]` citations + HITL approval queue
  - Multi-stage Dockerfiles + single `docker compose up`
  - **One** cloud deploy (AWS App Runner / ECS Fargate + RDS, or Azure Container Apps — pick one)
  - Updated `README.md` with retrieval ablation table, cost/reliability table, failure-mode matrix, and 2-minute demo script
- **Deferred to Stretch / Future Work**:
  - FinOps UI polish & charts
  - Multi-cloud Terraform (`aws` + `azure` simultaneously)
  - Custom Arabic/German Presidio recognizers + per-recognizer recall tests (remove AR/DE PII claims from docs until built)
  - Antigravity `/browser` visual verification recordings

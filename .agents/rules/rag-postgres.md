---
description: Hybrid RAG + PostgreSQL 16 isolation rules for SentinelMCP
globs: "services/rag_engine/**, services/ingestion_worker/**, infra/migrations/**"
---
- Every SQL query on `policy_chunks`, `semantic_cache`, `disputes_ledger`, `llm_usage_ledger`, and `compliance_audit_log` must bind `WHERE tenant_id = $JWT_TENANT_ID` in parameterized CTEs.
- Always run Microsoft Presidio PII redaction before embedding generation and PostgreSQL storage.
- Preserve 1-indexed `page_num` and return mandatory `[doc_id, p.N]` citations on non-abstained claims.

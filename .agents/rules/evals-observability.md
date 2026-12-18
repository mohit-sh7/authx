---
description: Evaluation & Observability rules for SentinelMCP
globs: "evals/**, .github/workflows/ci-evals.yml"
---
- Never lower CI merge gate thresholds:
  - English Policy RAG: Recall@5 >= 0.85 and Faithfulness >= 0.90
  - Bilingual Retrieval (AR/DE -> EN): Recall@5 >= 0.80
  - Abstention & Grounding: Abstention >= 90%
  - Agentic & Security: Injection Block >= 95% and HITL = 100%
- Propagate W3C `traceparent` across MCP boundaries and log LLM calls to `llm_usage_ledger`.

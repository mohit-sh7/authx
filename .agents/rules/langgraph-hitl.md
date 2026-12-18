---
description: LangGraph HITL StateGraph & Replay-Safety rules for SentinelMCP
globs: "services/orchestrator/**"
---
- Keep `recursion_limit=8` and checkpoint durably with `AsyncPostgresSaver`.
- Never wrap `interrupt()` in a bare `try/except` or `while True` loop.
- Keep all logic before `interrupt()` strictly side-effect-free (resumed nodes replay from line 1).
- Keep `thread_id` under 255 characters (`{tenant_slug}:{uuid7}`) and strip `approver_jwt` before logging `tool_args_redacted`.

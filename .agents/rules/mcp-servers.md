---
description: Scoped Stateless Streamable HTTP MCP v2 rules for SentinelMCP
globs: "mcp_servers/**"
---
- Expose only the 7 intent-based tools across `ledger_mcp` (4 read tools) and `actions_mcp` (3 write tools).
- Enforce SEP-2243 `Mcp-Method` and `Mcp-Name` header validation returning JSON-RPC `-32020` on mismatch.
- Never include `tenant_id` in any tool `inputSchema`; always bind `WHERE tenant_id = JWT.tenant_id`.
- Wrap untrusted customer notes in `<untrusted_record>` and require `idempotency_key` + HITL on all `actions_mcp` writes.

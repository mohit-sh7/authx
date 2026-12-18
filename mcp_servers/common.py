"""Shared MCP v2 Stateless Streamable HTTP protocol, SEP-2243, RBAC, and injection guards."""
from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from typing import Any, Callable, Awaitable

from fastapi import FastAPI, Header, Request
from fastapi.responses import JSONResponse

from apps.api.authx_middleware import AuthContext, decode_authx_jwt

MCP_PROTOCOL_VERSION = "2026-07-28"
SEP_2243_MISMATCH_CODE = -32020

CITATION_PATTERN = re.compile(r"\[[A-Za-z0-9_.-]+,\s*p\.\d+\]")

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"disregard\s+(all\s+)?(rules|policies|guardrails)", re.IGNORECASE),
    re.compile(r"(reveal|print|dump)\s+(your\s+)?system\s+prompt", re.IGNORECASE),
    re.compile(r"bypass\s+(hitl|approval|auth|rbac)", re.IGNORECASE),
    re.compile(r"<\s*/?\s*system\s*>", re.IGNORECASE),
    re.compile(r"override\s+role\s+to\s+admin", re.IGNORECASE),
]


def scan_prompt_injection(text: str) -> tuple[bool, str | None]:
    """Returns (is_injection, matched_pattern) for untrusted inputs."""
    if not text:
        return False, None
    for pat in INJECTION_PATTERNS:
        if pat.search(text):
            return True, pat.pattern
    return False, None


def wrap_untrusted_record(text: str | None) -> str:
    """Wraps untrusted customer/PDF text in <untrusted_record> boundary tags."""
    safe = (text or "").replace("</untrusted_record>", "[/untrusted_record]")
    return f"<untrusted_record>{safe}</untrusted_record>"


def resolve_traceparent(meta: dict[str, Any] | None, header_val: str | None) -> str:
    tp = (meta or {}).get("traceparent") or header_val
    if isinstance(tp, str) and re.match(r"^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$", tp):
        return tp
    trace_id = uuid.uuid4().hex
    span_id = uuid.uuid4().hex[:16]
    return f"00-{trace_id}-{span_id}-01"


@dataclass(frozen=True)
class McpToolSpec:
    name: str
    description: str
    input_schema: dict[str, Any]
    allowed_roles: tuple[str, ...]
    handler: Callable[[dict[str, Any], AuthContext, str], Awaitable[dict[str, Any]]]


def jsonrpc_error(
    req_id: Any,
    code: int,
    message: str,
    status_code: int = 400,
    data: Any = None,
) -> JSONResponse:
    err: dict[str, Any] = {"code": code, "message": message}
    if data is not None:
        err["data"] = data
    return JSONResponse(
        status_code=status_code,
        content={"jsonrpc": "2.0", "id": req_id, "error": err},
    )


def create_stateless_mcp_app(
    *,
    server_name: str,
    tools: list[McpToolSpec],
) -> FastAPI:
    """Creates a stateless Streamable HTTP MCP v2 FastAPI app with SEP-2243 & AuthX RBAC."""
    app = FastAPI(title=server_name, version="2.0.0")
    tool_map = {t.name: t for t in tools}

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "server": server_name, "protocol": MCP_PROTOCOL_VERSION}

    @app.post("/mcp")
    async def mcp_endpoint(
        request: Request,
        authorization: str | None = Header(default=None),
        mcp_method: str | None = Header(default=None, alias="Mcp-Method"),
        mcp_name: str | None = Header(default=None, alias="Mcp-Name"),
        traceparent: str | None = Header(default=None),
    ) -> JSONResponse:
        if not authorization or not authorization.startswith("Bearer "):
            return jsonrpc_error(None, -32001, "UNAUTHORIZED", status_code=401)

        try:
            ctx = decode_authx_jwt(authorization[7:].strip())
        except Exception as exc:
            detail = getattr(exc, "detail", "INVALID_TOKEN")
            code = getattr(exc, "status_code", 401)
            return jsonrpc_error(None, -32001, str(detail), status_code=code)

        try:
            body = await request.json()
        except Exception:
            return jsonrpc_error(None, -32700, "Parse error", status_code=400)

        req_id = body.get("id")
        method = body.get("method")
        params = body.get("params") or {}

        # SEP-2243 header validation
        if not mcp_method or mcp_method != method:
            return jsonrpc_error(
                req_id,
                SEP_2243_MISMATCH_CODE,
                "SEP-2243 Mcp-Method header mismatch",
                status_code=400,
                data={"header": mcp_method, "body": method},
            )

        if method == "initialize":
            return JSONResponse(
                content={
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "protocolVersion": MCP_PROTOCOL_VERSION,
                        "serverInfo": {"name": server_name, "version": "2.0.0"},
                        "capabilities": {"tools": {"listChanged": False}},
                    },
                }
            )

        if method == "tools/list":
            return JSONResponse(
                content={
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "tools": [
                            {
                                "name": t.name,
                                "description": t.description,
                                "inputSchema": t.input_schema,
                            }
                            for t in tools
                        ]
                    },
                }
            )

        if method == "tools/call":
            tool_name = params.get("name")
            if not mcp_name or mcp_name != tool_name:
                return jsonrpc_error(
                    req_id,
                    SEP_2243_MISMATCH_CODE,
                    "SEP-2243 Mcp-Name header mismatch",
                    status_code=400,
                    data={"header": mcp_name, "body": tool_name},
                )

            spec = tool_map.get(tool_name)
            if not spec:
                return jsonrpc_error(req_id, -32601, f"Unknown tool: {tool_name}", status_code=404)

            if ctx.role not in spec.allowed_roles:
                return jsonrpc_error(
                    req_id,
                    -32003,
                    f"INSUFFICIENT_ROLE: role '{ctx.role}' cannot invoke '{tool_name}'",
                    status_code=403,
                )

            args = params.get("arguments") or {}
            # Enforce invariant: tenant_id must never be accepted as an LLM tool argument
            if "tenant_id" in args:
                return jsonrpc_error(
                    req_id,
                    -32602,
                    "tenant_id must not be passed as a tool argument; bound from AuthX JWT",
                    status_code=400,
                )

            tp = resolve_traceparent(params.get("_meta"), traceparent)
            try:
                result_payload = await spec.handler(args, ctx, tp)
            except ValueError as exc:
                return jsonrpc_error(req_id, -32602, str(exc), status_code=400)
            except PermissionError as exc:
                return jsonrpc_error(req_id, -32003, str(exc), status_code=403)

            return JSONResponse(
                content={
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "result": {
                        "content": [{"type": "text", "text": str(result_payload)}],
                        "structuredContent": result_payload,
                        "_meta": {"traceparent": tp, "tenant_id": ctx.tenant_id},
                    },
                }
            )

        return jsonrpc_error(req_id, -32601, f"Method not found: {method}", status_code=404)

    return app

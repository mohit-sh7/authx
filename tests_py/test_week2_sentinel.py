"""Week 2 SentinelMCP verification tests: SEP-2243 -32020, RBAC, Citations, LangGraph HITL."""
from __future__ import annotations

import os
from unittest.mock import AsyncMock, patch

import jwt
from fastapi.testclient import TestClient
from langgraph.types import Command

from mcp_servers.actions_mcp.server import app as actions_app
from mcp_servers.common import MCP_PROTOCOL_VERSION, SEP_2243_MISMATCH_CODE
from mcp_servers.ledger_mcp.server import app as ledger_app
from services.orchestrator.graph import RECURSION_LIMIT, build_sentinel_graph

JWT_SECRET = os.getenv("AUTHX_JWT_SECRET", "test_access_secret_32_bytes_minimum_value")


def _make_jwt(role: str = "analyst", tenant_id: str = "tenant-a", user_id: str = "u-1") -> str:
    return jwt.encode(
        {
            "sub": user_id,
            "sessionId": "sess-1",
            "projectId": "proj-1",
            "tenant_id": tenant_id,
            "role": role,
        },
        JWT_SECRET,
        algorithm="HS256",
    )


def test_sep_2243_header_mismatch_returns_minus_32020() -> None:
    client = TestClient(ledger_app)
    token = _make_jwt(role="analyst")
    resp = client.post(
        "/mcp",
        headers={
            "Authorization": f"Bearer {token}",
            "Mcp-Method": "tools/list",
            "Mcp-Name": "get_merchant_sla",
        },
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": "get_merchant_sla", "arguments": {"merchant_id": "m1"}},
        },
    )
    assert resp.status_code == 400
    assert resp.json()["error"]["code"] == SEP_2243_MISMATCH_CODE


def test_mcp_tool_counts_and_tenant_id_forbidden_in_args() -> None:
    ledger_client = TestClient(ledger_app)
    actions_client = TestClient(actions_app)
    token = _make_jwt(role="approver")

    l_list = ledger_client.post(
        "/mcp",
        headers={"Authorization": f"Bearer {token}", "Mcp-Method": "tools/list"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
    )
    assert l_list.status_code == 200
    assert len(l_list.json()["result"]["tools"]) == 4

    a_list = actions_client.post(
        "/mcp",
        headers={"Authorization": f"Bearer {token}", "Mcp-Method": "tools/list"},
        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
    )
    assert a_list.status_code == 200
    assert len(a_list.json()["result"]["tools"]) == 3

    # tenant_id in tool arguments must be rejected
    bad_call = ledger_client.post(
        "/mcp",
        headers={
            "Authorization": f"Bearer {token}",
            "Mcp-Method": "tools/call",
            "Mcp-Name": "get_merchant_sla",
        },
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "get_merchant_sla",
                "arguments": {"merchant_id": "m1", "tenant_id": "tenant-b"},
            },
        },
    )
    assert bad_call.status_code == 400
    assert bad_call.json()["error"]["code"] == -32602


def test_mcp_rbac_and_citation_regex_enforcement() -> None:
    ledger_client = TestClient(ledger_app)
    actions_client = TestClient(actions_app)

    # viewer cannot call ledger_mcp tools
    viewer_tok = _make_jwt(role="viewer")
    r_view = ledger_client.post(
        "/mcp",
        headers={
            "Authorization": f"Bearer {viewer_tok}",
            "Mcp-Method": "tools/call",
            "Mcp-Name": "get_merchant_sla",
        },
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": "get_merchant_sla", "arguments": {"merchant_id": "m1"}},
        },
    )
    assert r_view.status_code == 403

    # analyst cannot call flag_account_for_fraud
    analyst_tok = _make_jwt(role="analyst")
    r_fraud = actions_client.post(
        "/mcp",
        headers={
            "Authorization": f"Bearer {analyst_tok}",
            "Mcp-Method": "tools/call",
            "Mcp-Name": "flag_account_for_fraud",
        },
        json={
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {
                "name": "flag_account_for_fraud",
                "arguments": {
                    "customer_id": "c1",
                    "severity": "HIGH",
                    "evidence_summary": "3 chargebacks",
                    "idempotency_key": "idem-1",
                },
            },
        },
    )
    assert r_fraud.status_code == 403

    # post_dispute_resolution_note enforces [doc_id, p.N] citation format
    bad_cite = actions_client.post(
        "/mcp",
        headers={
            "Authorization": f"Bearer {analyst_tok}",
            "Mcp-Method": "tools/call",
            "Mcp-Name": "post_dispute_resolution_note",
        },
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "post_dispute_resolution_note",
                "arguments": {
                    "dispute_id": "d1",
                    "status": "RESOLVED",
                    "citations": ["invalid-citation"],
                    "idempotency_key": "idem-2",
                },
            },
        },
    )
    assert bad_cite.status_code == 400


async def test_langgraph_hitl_interrupt_and_jit_resume() -> None:
    graph = build_sentinel_graph()
    thread_id = "tenant-a:0193f1a2-0000-7000-8000-000000000001"
    config = {"configurable": {"thread_id": thread_id}, "recursion_limit": RECURSION_LIMIT}
    analyst_tok = _make_jwt(role="analyst", user_id="analyst-1")
    approver_tok = _make_jwt(role="approver", user_id="approver-1")

    with patch("services.orchestrator.graph._call_mcp_tool", new_callable=AsyncMock) as mock_mcp:
        mock_mcp.return_value = {"abstained": True, "citations": []}
        paused = await graph.ainvoke(
            {
                "thread_id": thread_id,
                "tenant_id": "tenant-a",
                "actor_id": "analyst-1",
                "actor_jwt": analyst_tok,
                "user_message": "Please issue refund of 750 for txn_999",
            },
            config=config,
        )
        assert "__interrupt__" in paused

        # Mock live AuthX JIT returning 200 and actions_mcp returning REFUNDED
        class _FakeResp:
            status_code = 200
            text = "ok"

            def json(self):
                return {"valid": True, "user_id": "approver-1", "role": "approver"}

        mock_mcp.return_value = {"status": "REFUNDED", "idempotent_replay": False}
        with patch("httpx.AsyncClient.post", new_callable=AsyncMock, return_value=_FakeResp()):
            resumed = await graph.ainvoke(
                Command(resume={"decision": "approve", "approver_jwt": approver_tok}),
                config=config,
            )
        assert resumed["execution_result"]["status"] == "REFUNDED"
        assert resumed["audit_status"] == "LOGGED"

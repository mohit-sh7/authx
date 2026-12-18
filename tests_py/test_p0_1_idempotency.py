"""P0-1 Failing-First Tests: Deterministic idempotency_key & edit_amount superseded state."""
from __future__ import annotations

import asyncio
import os
from unittest.mock import AsyncMock, patch

import jwt
from langgraph.types import Command

from services.orchestrator.graph import (
    RECURSION_LIMIT,
    build_sentinel_graph,
    compute_idempotency_key,
)

JWT_SECRET = os.getenv("AUTHX_JWT_SECRET", "test_access_secret_32_bytes_minimum_value")


def _make_jwt(role: str = "approver", tenant_id: str = "tenant-a", user_id: str = "u-1") -> str:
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


def test_idempotency_key_is_canonical_sha256() -> None:
    k1 = compute_idempotency_key(
        thread_id="tenant-a:t1",
        checkpoint_id="cp-1",
        tool_name="issue_refund",
        final_args={"txn_id": "txn_1", "amount": 100.0, "reason_code": "DUP"},
        approver_decision_id="dec-1",
    )
    k2 = compute_idempotency_key(
        thread_id="tenant-a:t1",
        checkpoint_id="cp-1",
        tool_name="issue_refund",
        final_args={"reason_code": "DUP", "amount": 100.0, "txn_id": "txn_1"},
        approver_decision_id="dec-1",
    )
    k_edited = compute_idempotency_key(
        thread_id="tenant-a:t1",
        checkpoint_id="cp-1",
        tool_name="issue_refund",
        final_args={"txn_id": "txn_1", "amount": 250.0, "reason_code": "DUP"},
        approver_decision_id="dec-2",
    )
    assert len(k1) == 64
    assert k1 == k2
    assert k1 != k_edited


async def test_edit_amount_mints_new_key_and_marks_prior_superseded() -> None:
    graph = build_sentinel_graph()
    thread_id = "tenant-a:0193f1a2-0000-7000-8000-00000000p01"
    config = {"configurable": {"thread_id": thread_id}, "recursion_limit": RECURSION_LIMIT}
    analyst_tok = _make_jwt(role="analyst", user_id="analyst-1")
    approver_tok = _make_jwt(role="approver", user_id="approver-1")

    captured_calls: list[dict] = []

    async def _fake_mcp(url, jwt_token, tool_name, arguments, traceparent):
        captured_calls.append({"tool": tool_name, "arguments": dict(arguments)})
        if tool_name == "search_policy_kb":
            return {"abstained": True, "citations": []}
        return {"status": "REFUNDED", "idempotent_replay": False, **arguments}

    class _FakeResp:
        status_code = 200
        text = "ok"

        def json(self):
            return {"valid": True, "user_id": "approver-1", "role": "approver"}

    with patch("services.orchestrator.graph._call_mcp_tool", side_effect=_fake_mcp):
        paused = await graph.ainvoke(
            {
                "thread_id": thread_id,
                "tenant_id": "tenant-a",
                "actor_id": "analyst-1",
                "actor_jwt": analyst_tok,
                "user_message": "Please issue refund of 750 for txn_p01",
            },
            config=config,
        )
        assert "__interrupt__" in paused
        original_key = paused["proposed_write"]["arguments"]["idempotency_key"]

        with patch("httpx.AsyncClient.post", new_callable=AsyncMock, return_value=_FakeResp()):
            resumed = await graph.ainvoke(
                Command(
                    resume={
                        "decision": "edit_amount",
                        "approver_jwt": approver_tok,
                        "edit_amount": 250.0,
                        "approver_decision_id": "dec-edit-250",
                    }
                ),
                config=config,
            )

    refund_call = next(c for c in captured_calls if c["tool"] == "issue_refund")
    new_key = refund_call["arguments"]["idempotency_key"]
    assert refund_call["arguments"]["amount"] == 250.0
    assert new_key != original_key
    assert original_key in resumed.get("superseded_idempotency_keys", [])


async def test_parallel_resume_and_replay_single_refund_row() -> None:
    from apps.api.authx_middleware import AuthContext
    from mcp_servers.actions_mcp.server import issue_refund

    db_url = os.getenv("SENTINEL_DATABASE_URL")
    if not db_url:
        return

    import psycopg

    ctx = AuthContext(
        user_id="approver-1",
        session_id="sess-1",
        project_id="proj-1",
        tenant_id="tenant-p01-test",
        role="approver",
        mfa_verified=True,
        raw_token="tok",
    )
    txn_id = "txn_p01_parallel_001"
    idem_key = compute_idempotency_key(
        thread_id="tenant-p01-test:t1",
        checkpoint_id="cp-1",
        tool_name="issue_refund",
        final_args={"txn_id": txn_id, "amount": 120.0, "reason_code": "DUP"},
        approver_decision_id="dec-par-1",
    )

    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM disputes_ledger WHERE tenant_id = %s", (ctx.tenant_id,))
            cur.execute("DELETE FROM idempotency_records WHERE tenant_id = %s", (ctx.tenant_id,))
        conn.commit()

    # Parallel invocations with same idempotency_key
    r1, r2 = await asyncio.gather(
        issue_refund(
            {"txn_id": txn_id, "amount": 120.0, "reason_code": "DUP", "idempotency_key": idem_key},
            ctx,
            "00-" + "a" * 32 + "-" + "b" * 16 + "-01",
        ),
        issue_refund(
            {"txn_id": txn_id, "amount": 120.0, "reason_code": "DUP", "idempotency_key": idem_key},
            ctx,
            "00-" + "a" * 32 + "-" + "b" * 16 + "-01",
        ),
    )
    # Replay after restart
    r3 = await issue_refund(
        {"txn_id": txn_id, "amount": 120.0, "reason_code": "DUP", "idempotency_key": idem_key},
        ctx,
        "00-" + "a" * 32 + "-" + "b" * 16 + "-01",
    )
    assert r3["idempotent_replay"] is True
    assert {r1["status"], r2["status"], r3["status"]} == {"REFUNDED"}

    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT COUNT(*) FROM disputes_ledger WHERE tenant_id = %s AND txn_id = %s",
                (ctx.tenant_id, txn_id),
            )
            count = cur.fetchone()[0]
    assert count == 1

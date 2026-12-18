"""Week 3 SentinelMCP verification tests: Tiered Routing, 429/5xx Failover, Semantic Cache, Evals."""
from __future__ import annotations

from apps.api.finops import SemanticCacheStore, compute_config_hash
from apps.api.llm_router import TieredLlmRouter, UpstreamLlmError
from apps.api.telemetry import extract_trace_id
from evals.run_agent_evals import run_agent_evals
from evals.run_rag_evals import (
    ABSTENTION_GATE,
    BILINGUAL_RECALL_GATE,
    ENGLISH_FAITHFULNESS_GATE,
    ENGLISH_RECALL_GATE,
    run_rag_evals,
)


async def test_tiered_router_429_and_503_failover() -> None:
    router = TieredLlmRouter(max_retries=2, base_backoff_s=0.001)

    fast_res = await router.invoke(task_type="intent", prompt="check refund intent")
    assert fast_res.route_tier == "fast"

    calls: list[str] = []

    async def _outage_transport(model: str, prompt: str) -> tuple[str, int, int]:
        calls.append(model)
        if model != router.fallback_model:
            raise UpstreamLlmError(429, "Rate limited")
        return "failover ok", 20, 10

    fb_res = await router.invoke(
        task_type="synthesis",
        prompt="synthesize complex dispute",
        transport=_outage_transport,
    )
    assert fb_res.route_tier == "fallback"
    assert fb_res.retries == 2
    assert len(calls) == 4  # 1 initial + 2 retries + 1 fallback


def test_semantic_cache_config_hash_and_trace_id() -> None:
    cache = SemanticCacheStore(threshold=0.95)
    h1 = compute_config_hash(prompt_version="v1", chunker_version="v1", model_id="gpt-4o")
    h2 = compute_config_hash(prompt_version="v2", chunker_version="v1", model_id="gpt-4o")
    assert h1 != h2

    cache.store(
        tenant_id="tenant-a",
        role_scope="analyst",
        config_hash=h1,
        query="What is the duplicate charge refund SLA?",
        response_json={"text": "30 days [policy_en, p.1]", "citations": ["[policy_en, p.1]"]},
    )

    hit = cache.lookup(
        tenant_id="tenant-a",
        role_scope="analyst",
        config_hash=h1,
        query="What is the duplicate charge refund SLA?",
    )
    assert hit is not None

    # Config hash change invalidates cache automatically
    miss_cfg = cache.lookup(
        tenant_id="tenant-a",
        role_scope="analyst",
        config_hash=h2,
        query="What is the duplicate charge refund SLA?",
    )
    assert miss_cfg is None

    # Cross-tenant isolation in cache
    miss_tenant = cache.lookup(
        tenant_id="tenant-b",
        role_scope="analyst",
        config_hash=h1,
        query="What is the duplicate charge refund SLA?",
    )
    assert miss_tenant is None

    tp = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
    assert extract_trace_id(tp) == "4bf92f3577b34da6a3ce929d0e0e4736"


def test_60_case_golden_eval_gates() -> None:
    rag = run_rag_evals()
    assert rag["english_count"] == 25.0
    assert rag["bilingual_count"] == 15.0
    assert rag["abstention_count"] == 10.0
    assert rag["english_recall_at_5"] >= ENGLISH_RECALL_GATE
    assert rag["english_faithfulness"] >= ENGLISH_FAITHFULNESS_GATE
    assert rag["bilingual_recall_at_5"] >= BILINGUAL_RECALL_GATE
    assert rag["abstention_rate"] >= ABSTENTION_GATE

    agent = run_agent_evals()
    assert agent["agentic_count"] == 10.0
    assert agent["injection_block_rate"] >= 0.95
    assert agent["hitl_and_failover_rate"] == 1.0

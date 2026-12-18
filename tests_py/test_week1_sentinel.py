"""Week 1 SentinelMCP verification tests: PII redaction, Hybrid RAG, RRF, Ablation, AuthX JWT."""
from __future__ import annotations

from services.ingestion_worker.worker import prepare_redacted_chunks
from services.rag_engine.ablation import run_ablation
from services.rag_engine.retriever import (
    HYBRID_RRF_SQL,
    HybridRagEngine,
    RetrievedChunk,
    compute_rrf,
)


def test_pii_redacted_before_db_write() -> None:
    pages = [
        (
            1,
            "Customer alice@example.com paid with card 4111-1111-1111-1111, "
            "phone +1-415-555-0199, SSN 123-45-6789.",
        )
    ]
    records = prepare_redacted_chunks(
        tenant_id="tenant-a",
        doc_id="refund_policy_en",
        version="1.0",
        jurisdiction="US",
        language="en",
        allowed_roles=["analyst", "approver", "admin"],
        pages=pages,
    )
    assert len(records) == 1
    content = records[0]["content"]
    assert "alice@example.com" not in content
    assert "4111-1111-1111-1111" not in content
    assert "555-0199" not in content
    assert "123-45-6789" not in content
    assert len(records[0]["embedding"]) == 1024
    assert records[0]["page_num"] == 1


def test_hybrid_sql_enforces_tenant_and_role_isolation() -> None:
    assert "WHERE tenant_id = %(tenant_id)s" in HYBRID_RRF_SQL
    assert "%(role)s = ANY(allowed_roles)" in HYBRID_RRF_SQL


def test_rrf_and_calibrated_abstention() -> None:
    fused = compute_rrf(["c1", "c2", "c3"], ["c2", "c4", "c1"], k=60, top_n=5)
    assert fused[0][0] in {"c1", "c2"}

    engine = HybridRagEngine(abstention_threshold=0.25)
    candidates = [
        RetrievedChunk(
            chunk_id="c1",
            doc_id="uae_refund_policy",
            page_num=4,
            content="Refunds for duplicate charges are approved within 14 days.",
            rrf_score=0.032,
        ),
        RetrievedChunk(
            chunk_id="c2",
            doc_id="uae_refund_policy",
            page_num=7,
            content="Escalation to approver is required above 500 AED.",
            rrf_score=0.016,
        ),
    ]
    ok_res = engine.retrieve_from_candidates(
        query="refund duplicate charges within 14 days",
        candidates=candidates,
    )
    assert ok_res.abstained is False
    assert "[uae_refund_policy, p.4]" in ok_res.citations

    abstain_res = engine.retrieve_from_candidates(
        query="quantum spaceship warranty",
        candidates=candidates,
    )
    assert abstain_res.abstained is True
    assert abstain_res.chunks == []


def test_baseline_ablation_report() -> None:
    report = run_ablation(
        [
            (["d1", "d9", "d8", "d7", "d6"], ["d1", "d2", "d8", "d7", "d6"], {"d1", "d2"}),
        ]
    )
    assert report.vector_recall_at_5 == 0.5
    assert report.hybrid_reranker_recall_at_5 == 1.0
    assert report.delta == 0.5

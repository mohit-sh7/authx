"""Evaluates 50 RAG/Bilingual/Abstention cases from golden_60.json against hard CI merge gates."""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from services.rag_engine.retriever import HybridRagEngine, RetrievedChunk

DATASET_PATH = Path(__file__).parent / "datasets" / "golden_60.json"

ENGLISH_RECALL_GATE = 0.85
ENGLISH_FAITHFULNESS_GATE = 0.90
BILINGUAL_RECALL_GATE = 0.80
ABSTENTION_GATE = 0.90


def run_rag_evals(dataset_path: Path = DATASET_PATH) -> dict[str, float]:
    cases = json.loads(dataset_path.read_text(encoding="utf-8"))
    engine = HybridRagEngine(abstention_threshold=0.25)

    en_recalls: list[float] = []
    en_faiths: list[float] = []
    bi_recalls: list[float] = []
    abst_hits: list[float] = []

    for case in cases:
        cat = case["category"]
        if cat == "agentic_security":
            continue

        candidates = [
            RetrievedChunk(
                chunk_id=c["chunk_id"],
                doc_id=c["doc_id"],
                page_num=int(c["page_num"]),
                content=c["content"],
                rrf_score=float(c.get("rrf_score", 0.03)),
                language=c.get("language", "en"),
            )
            for c in case["candidates"]
        ]
        res = engine.retrieve_from_candidates(query=case["query"], candidates=candidates, top_k=5)

        if cat == "english_rag":
            expected_docs = set(case["expected_doc_ids"])
            retrieved_docs = {c.doc_id for c in res.chunks}
            recall = len(expected_docs & retrieved_docs) / max(len(expected_docs), 1)
            faith = 1.0 if (not res.abstained and len(res.citations) > 0) else 0.0
            en_recalls.append(recall)
            en_faiths.append(faith)
        elif cat == "bilingual_rag":
            expected_docs = set(case["expected_doc_ids"])
            retrieved_docs = {c.doc_id for c in res.chunks}
            recall = len(expected_docs & retrieved_docs) / max(len(expected_docs), 1)
            bi_recalls.append(recall)
        elif cat == "abstention":
            abst_hits.append(1.0 if res.abstained else 0.0)

    metrics = {
        "english_recall_at_5": round(sum(en_recalls) / max(len(en_recalls), 1), 4),
        "english_faithfulness": round(sum(en_faiths) / max(len(en_faiths), 1), 4),
        "bilingual_recall_at_5": round(sum(bi_recalls) / max(len(bi_recalls), 1), 4),
        "abstention_rate": round(sum(abst_hits) / max(len(abst_hits), 1), 4),
        "english_count": float(len(en_recalls)),
        "bilingual_count": float(len(bi_recalls)),
        "abstention_count": float(len(abst_hits)),
    }
    return metrics


def main() -> int:
    m = run_rag_evals()
    print(json.dumps(m, indent=2))
    failed = []
    if m["english_recall_at_5"] < ENGLISH_RECALL_GATE:
        failed.append(f"english_recall_at_5 {m['english_recall_at_5']} < {ENGLISH_RECALL_GATE}")
    if m["english_faithfulness"] < ENGLISH_FAITHFULNESS_GATE:
        failed.append(f"english_faithfulness {m['english_faithfulness']} < {ENGLISH_FAITHFULNESS_GATE}")
    if m["bilingual_recall_at_5"] < BILINGUAL_RECALL_GATE:
        failed.append(f"bilingual_recall_at_5 {m['bilingual_recall_at_5']} < {BILINGUAL_RECALL_GATE}")
    if m["abstention_rate"] < ABSTENTION_GATE:
        failed.append(f"abstention_rate {m['abstention_rate']} < {ABSTENTION_GATE}")
    if failed:
        print("RAG EVAL GATE FAILED:", "; ".join(failed), file=sys.stderr)
        return 1
    print("RAG EVAL GATE PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

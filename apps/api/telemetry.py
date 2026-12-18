"""Langfuse v5 W3C OpenTelemetry trace & score wrapper with graceful no-op fallback."""
from __future__ import annotations

import os
from typing import Any, Callable


def extract_trace_id(traceparent: str | None) -> str:
    if traceparent and traceparent.startswith("00-"):
        parts = traceparent.split("-")
        if len(parts) >= 2 and len(parts[1]) == 32:
            return parts[1]
    return "0" * 32


def observe_span(name: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """Uses Langfuse v5 @observe when configured, otherwise passes through."""
    if os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY"):
        try:
            from langfuse import observe

            return observe(name=name)
        except Exception:
            pass

    def _decorator(fn: Callable[..., Any]) -> Callable[..., Any]:
        return fn

    return _decorator


def record_langfuse_score(
    *,
    trace_id: str,
    name: str,
    value: float,
    comment: str | None = None,
) -> bool:
    """Emits a score via Langfuse v5 get_client().api.scores.create when configured."""
    if not (os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY")):
        return False
    try:
        from langfuse import get_client

        client = get_client()
        client.api.scores.create(
            trace_id=trace_id,
            name=name,
            value=value,
            comment=comment,
        )
        return True
    except Exception:
        return False

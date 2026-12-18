#!/usr/bin/env python3
"""Deterministic Antigravity PreToolUse safety gate for SentinelMCP."""
from __future__ import annotations

import json
import re
import sys

BLOCKED_FILE_PATTERNS = (
    r"(^|[\\/])\.env(\.|$)",
    r"(^|[\\/])\.agents[\\/]mcp_config\.json$",
)

BLOCKED_CMD_PATTERNS = (
    r"\bDROP\s+TABLE\b",
    r"\bFLUSHDB\b",
    r"\bKEYS\s+\*",
    r"\bterraform\s+destroy\b",
    r"\bprisma\s+migrate\s+reset\s+--force\b",
    r"\bgit\s+push\s+--force\b",
)


def deny(reason: str) -> int:
    print(json.dumps({"decision": "deny", "reason": reason}))
    return 0


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        return 0

    tool_input = payload.get("tool_input") or {}
    path = str(tool_input.get("Path") or tool_input.get("path") or "")
    for pat in BLOCKED_FILE_PATTERNS:
        if re.search(pat, path, re.IGNORECASE):
            return deny(f"Blocked access to sensitive config file: {path}")

    cmd = str(tool_input.get("CommandLine") or tool_input.get("command") or "")
    for pat in BLOCKED_CMD_PATTERNS:
        if re.search(pat, cmd, re.IGNORECASE):
            return deny(f"Blocked destructive command matching policy: {pat}")

    return 0


if __name__ == "__main__":
    sys.exit(main())

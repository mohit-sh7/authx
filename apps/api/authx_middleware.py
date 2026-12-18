"""AuthX JWT verification, RBAC guard, and live JIT re-authorization client."""
from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Iterable

import httpx
import jwt
from fastapi import Depends, Header, HTTPException, status

SENTINEL_ROLES = ("viewer", "analyst", "approver", "admin")


@dataclass(frozen=True)
class AuthContext:
    user_id: str
    session_id: str
    project_id: str
    tenant_id: str
    role: str
    mfa_verified: bool
    raw_token: str


def _jwt_secret() -> str:
    return os.getenv("AUTHX_JWT_SECRET", "test_access_secret_32_bytes_minimum_value")


def _authx_base_url() -> str:
    return os.getenv("AUTHX_BASE_URL", "http://localhost:3000").rstrip("/")


def decode_authx_jwt(token: str) -> AuthContext:
    try:
        payload = jwt.decode(token, _jwt_secret(), algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="INVALID_TOKEN",
        ) from exc

    sub = payload.get("sub")
    session_id = payload.get("sessionId")
    project_id = payload.get("projectId")
    tenant_id = payload.get("tenant_id")
    role = payload.get("role", "viewer")

    if not sub or not session_id or not project_id or not tenant_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="TENANT_CONTEXT_REQUIRED",
        )

    if role not in SENTINEL_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="INSUFFICIENT_ROLE",
        )

    return AuthContext(
        user_id=str(sub),
        session_id=str(session_id),
        project_id=str(project_id),
        tenant_id=str(tenant_id),
        role=str(role),
        mfa_verified=bool(payload.get("mfaVerified", False)),
        raw_token=token,
    )


async def get_auth_context(
    authorization: str | None = Header(default=None),
) -> AuthContext:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="UNAUTHORIZED",
        )
    token = authorization[7:].strip()
    return decode_authx_jwt(token)


def require_roles(allowed_roles: Iterable[str]):
    allowed = set(allowed_roles)

    async def _dependency(ctx: AuthContext = Depends(get_auth_context)) -> AuthContext:
        if ctx.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="INSUFFICIENT_ROLE",
            )
        return ctx

    return _dependency


async def verify_jit_with_authx(
    *,
    approver_jwt: str,
    required_roles: list[str],
    tenant_id: str,
) -> dict:
    """Calls AuthX live JIT re-verification; fails closed (403/401) if revoked."""
    url = f"{_authx_base_url()}/v1/sentinel/verify-jit"
    async with httpx.AsyncClient(timeout=5.0) as client:
        resp = await client.post(
            url,
            headers={"Authorization": f"Bearer {approver_jwt}"},
            json={"required_roles": required_roles, "tenant_id": tenant_id},
        )
    if resp.status_code != 200:
        detail = "BLOCKED_AUTH"
        try:
            detail = resp.json().get("error", detail)
        except Exception:
            pass
        raise HTTPException(status_code=resp.status_code, detail=detail)
    return resp.json()

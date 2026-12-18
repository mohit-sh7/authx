import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import prisma from "../src/config/prisma.js";
import { sessionService } from "../src/services/session.service.js";
import { tokenService } from "../src/services/token.service.js";
import {
  normalizeSentinelRole,
  resolveUserTenantClaims,
} from "../src/services/sentinelAuth.service.js";

const app = createApp();

describe("SentinelMCP AuthX integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes AuthX roles to SentinelMCP 4-tier RBAC roles", () => {
    expect(normalizeSentinelRole("viewer")).toBe("viewer");
    expect(normalizeSentinelRole("analyst")).toBe("analyst");
    expect(normalizeSentinelRole("member")).toBe("analyst");
    expect(normalizeSentinelRole("approver")).toBe("approver");
    expect(normalizeSentinelRole("admin")).toBe("admin");
    expect(normalizeSentinelRole("owner")).toBe("admin");
  });

  it("resolves tenant_id and role claims for JWT issuance", async () => {
    vi.spyOn(prisma.membership, "findFirst").mockResolvedValue({
      id: "mem-1",
      userId: "user-1",
      organizationId: "tenant-uae-01",
      role: "approver",
      createdAt: new Date(),
    } as any);

    const claims = await resolveUserTenantClaims("user-1", "proj-1");
    expect(claims).toEqual({
      tenant_id: "tenant-uae-01",
      role: "approver",
    });

    const jwtToken = tokenService.createAccessToken({
      sub: "user-1",
      sessionId: "sess-1",
      projectId: "proj-1",
      ...claims,
    });
    const decoded = tokenService.verifyAccessToken(jwtToken);
    expect(decoded.tenant_id).toBe("tenant-uae-01");
    expect(decoded.role).toBe("approver");
  });

  it("verifies live JIT authorization on /v1/sentinel/verify-jit", async () => {
    const token = tokenService.createAccessToken({
      sub: "user-1",
      sessionId: "sess-1",
      projectId: "proj-1",
      tenant_id: "tenant-a",
      role: "approver",
      mfaVerified: true,
    });

    vi.spyOn(sessionService, "getActive").mockResolvedValue({
      id: "sess-1",
      userId: "user-1",
      projectId: "proj-1",
      user: { id: "user-1", deletedAt: null },
    } as any);

    vi.spyOn(prisma.membership, "findUnique").mockResolvedValue({
      id: "mem-1",
      userId: "user-1",
      organizationId: "tenant-a",
      role: "approver",
      organization: {
        id: "tenant-a",
        projectId: "proj-1",
        deletedAt: null,
      },
    } as any);

    const res = await request(app)
      .post("/v1/sentinel/verify-jit")
      .set("Authorization", `Bearer ${token}`)
      .send({ required_roles: ["approver", "admin"], tenant_id: "tenant-a" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      valid: true,
      user_id: "user-1",
      session_id: "sess-1",
      project_id: "proj-1",
      tenant_id: "tenant-a",
      role: "approver",
      mfa_verified: true,
    });
  });

  it("fails closed (403) when approver role is revoked mid-pause", async () => {
    const token = tokenService.createAccessToken({
      sub: "user-1",
      sessionId: "sess-1",
      projectId: "proj-1",
      tenant_id: "tenant-a",
      role: "approver",
    });

    vi.spyOn(sessionService, "getActive").mockResolvedValue({
      id: "sess-1",
      userId: "user-1",
      projectId: "proj-1",
      user: { id: "user-1", deletedAt: null },
    } as any);

    // Role downgraded to viewer in DB mid-pause
    vi.spyOn(prisma.membership, "findUnique").mockResolvedValue({
      id: "mem-1",
      userId: "user-1",
      organizationId: "tenant-a",
      role: "viewer",
      organization: {
        id: "tenant-a",
        projectId: "proj-1",
        deletedAt: null,
      },
    } as any);

    const res = await request(app)
      .post("/v1/sentinel/verify-jit")
      .set("Authorization", `Bearer ${token}`)
      .send({ required_roles: ["approver", "admin"] });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("INSUFFICIENT_ROLE");
  });

  it("fails closed (403) on cross-tenant mismatch", async () => {
    const token = tokenService.createAccessToken({
      sub: "user-1",
      sessionId: "sess-1",
      projectId: "proj-1",
      tenant_id: "tenant-a",
      role: "admin",
    });

    vi.spyOn(sessionService, "getActive").mockResolvedValue({
      id: "sess-1",
      userId: "user-1",
      projectId: "proj-1",
      user: { id: "user-1", deletedAt: null },
    } as any);

    const res = await request(app)
      .post("/v1/sentinel/verify-jit")
      .set("Authorization", `Bearer ${token}`)
      .send({ tenant_id: "tenant-b" });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("TENANT_MISMATCH");
  });
});

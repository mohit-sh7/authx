import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { formatAuditLogsCsv } from "../src/modules/audit/audit.service.js";

const app = createApp();

describe("Frontend-aligned backend endpoints", () => {
  it("protects GET /v1/users/:userId, GET /v1/audit/export, and DELETE /v1/orgs/:orgId/members/:memberId", async () => {
    const userRes = await request(app).get("/v1/users/user-1?projectId=proj-1");
    expect(userRes.status).toBe(401);

    const exportRes = await request(app).get("/v1/audit/export?projectId=proj-1");
    expect(exportRes.status).toBe(401);

    const memberRes = await request(app).delete("/v1/orgs/org-1/members/mem-1");
    expect(memberRes.status).toBe(401);
  });

  it("escapes CSV cells to prevent spreadsheet formula injection", () => {
    const csv = formatAuditLogsCsv([
      {
        id: "evt_1",
        event: "USER_LOGIN",
        userId: "=cmd|' /C calc'!A0",
        metadata: { note: 'hello "world"' },
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    ]);

    expect(csv).toContain("\"'=cmd|' /C calc'!A0\"");
    expect(csv).toContain('"{""note"":""hello \\""world\\""""}"');
  });
});

import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

const app = createApp();

describe("System health", () => {
  it("GET /health should return ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("GET /ready should return ready", async () => {
    const res = await request(app).get("/ready");
    expect([200, 503]).toContain(res.status);
  });
});

describe("Auth protection", () => {
  it("blocks unauthenticated access", async () => {
    const res = await request(app).get("/v1/users/me");
    expect(res.status).toBe(401);
  });
});
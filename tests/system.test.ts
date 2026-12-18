import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

const app = createApp();

describe("System health", () => {
  it("GET /health returns ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("GET /ready returns dependency status without hanging", async () => {
    const res = await request(app).get("/ready");
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty("dependencies");
  });
});

describe("Platform route protection", () => {
  it("blocks unauthenticated GET /v1/users", async () => {
    const res = await request(app).get("/v1/users");
    expect(res.status).toBe(401);
  });

  it("blocks unauthenticated GET /v1/projects", async () => {
    const res = await request(app).get("/v1/projects");
    expect(res.status).toBe(401);
  });
});

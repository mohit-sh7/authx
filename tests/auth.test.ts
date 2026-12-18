import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

const app = createApp();

describe("Auth routes", () => {
  it("rejects tenant register without x-project-key", async () => {
    const res = await request(app)
      .post("/v1/auth/register")
      .send({ email: "user@example.com", password: "password123" });
    expect(res.status).toBe(401);
  });

  it("rejects tenant login without x-project-key", async () => {
    const res = await request(app)
      .post("/v1/auth/login")
      .send({ identifier: "user@example.com", credential: "password123" });
    expect(res.status).toBe(401);
  });

  it("rejects unauthenticated /v1/devices", async () => {
    const res = await request(app).get("/v1/devices");
    expect(res.status).toBe(401);
  });

  it("rejects unauthenticated /v1/platform/auth/me", async () => {
    const res = await request(app).get("/v1/platform/auth/me");
    expect(res.status).toBe(401);
  });
});

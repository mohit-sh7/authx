import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

const app = createApp();

describe("WebAuthn", () => {
  it("blocks webauthn login options without project", async () => {
    const res = await request(app)
      .post("/v1/webauthn/login/options")
      .send({ identifier: "test@example.com" });

    expect(res.status).toBe(401);
  });
});

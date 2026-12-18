import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

const app = createApp();

describe("MFA", () => {
  it("blocks MFA routes without authentication", async () => {
    const res = await request(app).post("/v1/mfa/email/send");
    expect(res.status).toBe(401);

    const verifyRes = await request(app)
      .post("/v1/mfa/email/verify")
      .send({ code: "123456" });
    expect(verifyRes.status).toBe(401);
  });
});

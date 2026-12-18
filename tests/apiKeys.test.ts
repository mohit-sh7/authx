import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { apiKeyService } from "../src/services/apiKey.service.js";

const app = createApp();

describe("API Keys", () => {
  it("cannot list or create api keys without platform auth", async () => {
    const createRes = await request(app).post("/v1/api-keys").send({});
    expect(createRes.status).toBe(401);

    const listRes = await request(app).get("/v1/api-keys?orgId=org123");
    expect(listRes.status).toBe(401);
  });

  it("generates and verifies keys consistently with 12-char prefixes", () => {
    const raw = apiKeyService.generateRawKey("pk_live");
    const hash = apiKeyService.hashKey(raw);
    const prefix = apiKeyService.extractPrefix(raw);

    expect(prefix).toBe(raw.slice(0, 12));
    expect(prefix?.startsWith("pk_live_")).toBe(true);
    expect(apiKeyService.verifyKey(raw, hash)).toBe(true);
    expect(apiKeyService.verifyKey(`${raw}x`, hash)).toBe(false);
  });
});

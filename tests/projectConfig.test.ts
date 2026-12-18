import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  mergeAuthConfig,
  mergeUiConfig,
  toPublicProjectConfig,
  assertProviderEnabled,
} from "../src/modules/projects/projects.config.js";

const app = createApp();

describe("Project provider & UI config", () => {
  it("protects PATCH /v1/projects/:id/config without platform auth", async () => {
    const res = await request(app)
      .patch("/v1/projects/proj-1/config")
      .send({ uiConfig: { theme: "dark" } });
    expect(res.status).toBe(401);
  });

  it("encrypts OAuth secrets and never exposes them in public config", () => {
    const authConfig = mergeAuthConfig(null, {
      providers: {
        password: false,
        google: {
          enabled: true,
          clientId: "google-client-123",
          clientSecret: "super-secret-value",
        },
      },
      mfa: { required: true },
    });

    expect(authConfig.providers.google.clientSecretEnc?.startsWith("enc:v1:")).toBe(
      true
    );

    const uiConfig = mergeUiConfig(null, {
      theme: "dark",
      layout: "split",
      primaryColor: "#10b981",
    });

    const pub = toPublicProjectConfig({
      id: "proj-1",
      name: "Acme",
      allowedOrigins: ["https://acme.test"],
      authConfig,
      uiConfig,
    });

    expect(pub.providers.password).toBe(false);
    expect(pub.providers.google).toEqual({
      enabled: true,
      clientId: "google-client-123",
    });
    expect(JSON.stringify(pub)).not.toContain("super-secret-value");
    expect(JSON.stringify(pub)).not.toContain("clientSecretEnc");
    expect(pub.mfa.required).toBe(true);
    expect(pub.ui.theme).toBe("dark");
    expect(pub.ui.layout).toBe("split");
    expect(pub.ui.primaryColor).toBe("#10b981");
  });

  it("enforces disabled providers with 403 PROVIDER_DISABLED", () => {
    const authConfig = mergeAuthConfig(null, {
      providers: { magicLink: false, passkeys: false },
      mfa: { totp: false },
    });

    expect(() => assertProviderEnabled(authConfig, "password")).not.toThrow();
    expect(() => assertProviderEnabled(authConfig, "magicLink")).toThrow(
      "PROVIDER_DISABLED"
    );
    expect(() => assertProviderEnabled(authConfig, "passkeys")).toThrow(
      "PROVIDER_DISABLED"
    );
    expect(() => assertProviderEnabled(authConfig, "totp")).toThrow(
      "PROVIDER_DISABLED"
    );
  });
});

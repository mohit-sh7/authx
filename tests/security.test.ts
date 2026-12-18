import { describe, it, expect } from "vitest";
import { passwordService } from "../src/services/password.service.js";
import { encryptSecret, decryptSecret } from "../src/shared/crypto/encryption.js";
import { AppError } from "../src/shared/errors.js";
import { errorHandler } from "../src/middlewares/errorHandler.js";
import bcrypt from "bcrypt";

describe("Security primitives", () => {
  it("hashes and verifies passwords with argon2id and legacy bcrypt", async () => {
    const argonHash = await passwordService.hash("StrongPass!123");
    expect(argonHash.startsWith("$argon2")).toBe(true);
    expect(await passwordService.verify("StrongPass!123", argonHash)).toBe(true);
    expect(await passwordService.verify("WrongPass", argonHash)).toBe(false);

    const bcryptHash = await bcrypt.hash("LegacyPass!123", 4);
    expect(await passwordService.verify("LegacyPass!123", bcryptHash)).toBe(true);
    expect(await passwordService.verify("WrongPass", bcryptHash)).toBe(false);
  });

  it("encrypts and decrypts secrets with AES-256-GCM and handles legacy plaintext", () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const encrypted = encryptSecret(secret);

    expect(encrypted.startsWith("enc:v1:")).toBe(true);
    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
    expect(decryptSecret(secret)).toBe(secret);
  });

  it("maps AppError and service error codes to proper HTTP status codes", () => {
    const createMockRes = () => {
      const res: any = { statusCode: 200, body: undefined };
      res.status = (code: number) => {
        res.statusCode = code;
        return res;
      };
      res.json = (payload: unknown) => {
        res.body = payload;
        return res;
      };
      return res;
    };

    const res1 = createMockRes();
    errorHandler(new AppError("FORBIDDEN", 403), {} as any, res1, () => {});
    expect(res1.statusCode).toBe(403);
    expect(res1.body).toEqual({ error: "FORBIDDEN" });

    const res2 = createMockRes();
    errorHandler(new Error("EMAIL_ALREADY_REGISTERED"), {} as any, res2, () => {});
    expect(res2.statusCode).toBe(409);
    expect(res2.body).toEqual({ error: "EMAIL_ALREADY_REGISTERED" });
  });
});

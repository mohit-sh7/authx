// src/config/env.ts
import "dotenv/config";

/**
 * Ensures required environment variables exist.
 * Fails fast on boot.
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  /* =====================
     Runtime
  ===================== */
  NODE_ENV: process.env.NODE_ENV ?? "development",

  // ✅ ADD THIS
  PORT: process.env.PORT ? Number(process.env.PORT) : undefined,

  /* =====================
     Database
  ===================== */
  DATABASE_URL: required("DATABASE_URL"),

  /* =====================
     JWT
  ===================== */
  JWT_ACCESS_SECRET: required("JWT_ACCESS_SECRET"),
  JWT_REFRESH_SECRET: required("JWT_REFRESH_SECRET"),

  ACCESS_TOKEN_TTL: process.env.ACCESS_TOKEN_TTL ?? "15m",
  REFRESH_TOKEN_TTL: process.env.REFRESH_TOKEN_TTL ?? "30d",

  /* =====================
     Redis
  ===================== */
  REDIS_URL: required("REDIS_URL"),

  /* =====================
     MFA Encryption (32-byte base64)
  ===================== */
  MFA_ENCRYPTION_KEY: required("MFA_ENCRYPTION_KEY"),

  /* =====================
     WebAuthn
  ===================== */
  WEBAUTHN_RP_ID: required("WEBAUTHN_RP_ID"),
  WEBAUTHN_RP_NAME: process.env.WEBAUTHN_RP_NAME ?? "AuthX",
  WEBAUTHN_ORIGIN: required("WEBAUTHN_ORIGIN"),

  /* =====================
     SMTP
  ===================== */
  SMTP_HOST: required("SMTP_HOST"),
  SMTP_PORT: Number(required("SMTP_PORT")),
  SMTP_USER: required("SMTP_USER"),
  SMTP_PASS: required("SMTP_PASS"),
  SMTP_FROM: required("SMTP_FROM"),
};
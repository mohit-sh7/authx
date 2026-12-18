// src/config/env.ts
import "dotenv/config";

const isTest =
  process.env.NODE_ENV === "test" || process.env.VITEST === "true";

function required(name: string, testFallback?: string): string {
  const value = process.env[name];
  if (value && value.trim() !== "") {
    return value;
  }
  if (isTest && testFallback !== undefined) {
    return testFallback;
  }
  throw new Error(`Missing required environment variable: ${name}`);
}

const disableEmail =
  process.env.DISABLE_EMAIL === "true" || isTest;

function emailRequired(name: string, fallback = ""): string {
  const value = process.env[name];
  if (value && value.trim() !== "") {
    return value;
  }
  if (disableEmail) {
    return fallback;
  }
  throw new Error(`Missing required environment variable: ${name}`);
}

const nodeEnv = process.env.NODE_ENV ?? "development";

export const env = {
  NODE_ENV: nodeEnv,
  IS_TEST: isTest,
  PORT: process.env.PORT ? Number(process.env.PORT) : 3000,

  CORS_ORIGIN: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  APP_URL: process.env.APP_URL ?? "http://localhost:5173",
  COOKIE_SECURE:
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === "true"
      : nodeEnv === "production",

  DATABASE_URL: required("DATABASE_URL", "file:./authx.db"),

  JWT_ACCESS_SECRET: required(
    "JWT_ACCESS_SECRET",
    "test_access_secret_32_bytes_minimum_value"
  ),
  JWT_REFRESH_SECRET: required(
    "JWT_REFRESH_SECRET",
    "test_refresh_secret_32_bytes_minimum_value"
  ),
  ACCESS_TOKEN_TTL: process.env.ACCESS_TOKEN_TTL ?? "15m",
  REFRESH_TOKEN_TTL: process.env.REFRESH_TOKEN_TTL ?? "30d",

  REDIS_URL: required("REDIS_URL", "redis://127.0.0.1:6379"),

  // 32-byte base64 key
  MFA_ENCRYPTION_KEY: required(
    "MFA_ENCRYPTION_KEY",
    "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
  ),

  WEBAUTHN_RP_ID: required("WEBAUTHN_RP_ID", "localhost"),
  WEBAUTHN_RP_NAME: process.env.WEBAUTHN_RP_NAME ?? "AuthX",
  WEBAUTHN_ORIGIN: required("WEBAUTHN_ORIGIN", "http://localhost:5173"),

  DISABLE_EMAIL: disableEmail,
  SMTP_HOST: emailRequired("SMTP_HOST"),
  SMTP_PORT: Number(emailRequired("SMTP_PORT", "587")),
  SMTP_USER: emailRequired("SMTP_USER"),
  SMTP_PASS: emailRequired("SMTP_PASS"),
  SMTP_FROM: emailRequired("SMTP_FROM", "AuthX <no-reply@authx.local>"),

  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
  GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI ?? "",

  GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID ?? "",
  GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET ?? "",
  GITHUB_REDIRECT_URI: process.env.GITHUB_REDIRECT_URI ?? "",
};

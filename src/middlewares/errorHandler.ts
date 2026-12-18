// src/middlewares/errorHandler.ts
import { Request, Response, NextFunction } from "express";
import { AppError } from "../shared/errors.js";

const ERROR_STATUS_MAP: Record<string, number> = {
  // 401
  UNAUTHORIZED: 401,
  UNAUTHENTICATED: 401,
  INVALID_TOKEN: 401,
  INVALID_CREDENTIALS: 401,
  INVALID_REFRESH_TOKEN: 401,
  SESSION_EXPIRED: 401,
  PROJECT_KEY_REQUIRED: 401,
  INVALID_PROJECT_KEY: 401,
  ORG_KEY_REQUIRED: 401,
  INVALID_ORG_KEY: 401,
  // 403
  FORBIDDEN: 403,
  PROVIDER_DISABLED: 403,
  PROJECT_MISMATCH: 403,
  NOT_ORG_MEMBER: 403,
  INSUFFICIENT_ROLE: 403,
  // 404
  USER_NOT_FOUND: 404,
  USER_DELETED: 404,
  PROJECT_NOT_FOUND: 404,
  ORGANIZATION_NOT_FOUND: 404,
  ORG_NOT_FOUND: 404,
  SESSION_NOT_FOUND: 404,
  API_KEY_NOT_FOUND: 404,
  WEBHOOK_NOT_FOUND: 404,
  CREDENTIAL_NOT_FOUND: 404,
  CHALLENGE_NOT_FOUND: 404,
  PASSKEY_NOT_FOUND: 404,
  // 409
  EMAIL_ALREADY_REGISTERED: 409,
  EMAIL_ALREADY_EXISTS: 409,
  CREDENTIAL_ALREADY_EXISTS: 409,
  // 400
  PROJECT_CONTEXT_REQUIRED: 400,
  USER_CONTEXT_REQUIRED: 400,
  VERIFICATION_FAILED: 400,
  ORG_CONTEXT_REQUIRED: 400,
  ORG_ID_REQUIRED: 400,
  IDENTIFIER_REQUIRED: 400,
  CREDENTIAL_REQUIRED: 400,
  EMAIL_NOT_AVAILABLE: 400,
  INVALID_OTP: 400,
  INVALID_TOTP_CODE: 400,
  MFA_TYPE_REQUIRED: 400,
  INVALID_RESET_TOKEN: 400,
  INVALID_MAGIC_LINK: 400,
  INVALID_INVITE: 400,
  INVALID_OAUTH_PROVIDER: 400,
  INVALID_OAUTH_STATE: 400,
  INVALID_REDIRECT_URI: 400,
  OAUTH_NOT_CONFIGURED: 400,
  OAUTH_EMAIL_REQUIRED: 400,
  INVALID_WEBHOOK_URL: 400,
  VALIDATION_ERROR: 400,
};

export function errorHandler(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ error: err.code });
  }

  const code =
    typeof err?.code === "string"
      ? err.code
      : typeof err?.message === "string"
        ? err.message
        : undefined;

  if (code && code in ERROR_STATUS_MAP) {
    return res.status(ERROR_STATUS_MAP[code]!).json({ error: code });
  }

  if (err?.name === "JsonWebTokenError" || err?.name === "TokenExpiredError") {
    return res.status(401).json({ error: "INVALID_TOKEN" });
  }

  console.error(err);
  return res.status(500).json({ error: "INTERNAL_SERVER_ERROR" });
}

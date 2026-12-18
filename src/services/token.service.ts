// src/services/token.service.ts
import jwt, { JwtPayload, Secret, SignOptions } from "jsonwebtoken";
import crypto from "crypto";
import { jwtConfig } from "../config/jwt.js";

export const SENTINEL_ROLES = [
  "viewer",
  "analyst",
  "approver",
  "admin",
] as const;

export type SentinelRole = (typeof SENTINEL_ROLES)[number];

export interface AccessTokenPayload {
  sub: string;
  sessionId: string;
  projectId: string;
  tenant_id?: string | undefined;
  role?: SentinelRole | undefined;
  mfaVerified?: boolean | undefined;
}

export const tokenService = {
  createAccessToken(payload: AccessTokenPayload): string {
    const secret: Secret = jwtConfig.access.secret;

    const options: SignOptions = {
      expiresIn: jwtConfig.access.expiresIn,
    };

    return jwt.sign(payload, secret, options);
  },

  verifyAccessToken(token: string): AccessTokenPayload {
    const secret: Secret = jwtConfig.access.secret;

    return jwt.verify(token, secret) as AccessTokenPayload;
  },

  createRefreshToken(sessionId: string): string {
    const random = crypto.randomBytes(32).toString("hex");
    return `${sessionId}.${random}`;
  },

  parseRefreshToken(token: string): string | null {
    const index = token.indexOf(".");
    if (index <= 0) return null;
    return token.slice(0, index);
  },
};

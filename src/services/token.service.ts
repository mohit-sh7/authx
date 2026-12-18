// src/services/token.service.ts
import jwt, { JwtPayload, Secret, SignOptions } from "jsonwebtoken";
import crypto from "crypto";
import { jwtConfig } from "../config/jwt.js";

interface AccessTokenPayload {
  sub: string;
  sessionId: string;
  projectId: string;
  mfaVerified?: boolean;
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

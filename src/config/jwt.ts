// src/config/jwt.ts
import { env } from "./env.js";
import type { StringValue } from "ms";

export const jwtConfig = {
  access: {
    secret: env.JWT_ACCESS_SECRET,
    expiresIn: env.ACCESS_TOKEN_TTL as StringValue,
  },
  refresh: {
    secret: env.JWT_REFRESH_SECRET,
    expiresIn: env.REFRESH_TOKEN_TTL as StringValue,
  },
};

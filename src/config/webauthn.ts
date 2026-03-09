// src/config/webauthn.ts
import { env } from "./env.js";

export const webauthnConfig = {
  rpID: env.WEBAUTHN_RP_ID,
  rpName: env.WEBAUTHN_RP_NAME,
  origin: env.WEBAUTHN_ORIGIN,

  authenticatorSelection: {
    residentKey: "preferred",
    userVerification: "preferred",
  },

  timeout: 60_000,
};
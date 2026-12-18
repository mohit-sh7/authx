// src/modules/platform-auth/platform-auth.routes.ts

import { Router } from "express";

import {
  registerPlatform,
  loginPlatform,
  refreshPlatform,
  logoutPlatform,
  mePlatform,
  deletePlatform,
  passkeyRegisterOptions,
  passkeyRegisterVerify,
  passkeyLoginOptions,
  passkeyLoginVerify,
  googleOAuthStart,
  googleOAuthCallback,
  githubOAuthStart,
  githubOAuthCallback,
} from "./platform-auth.controller.js";

import {
  authenticatePlatformUser,
} from "../../middlewares/authenticatePlatformUser.js";
import { rateLimit } from "../../middlewares/rateLimit.js";

const router = Router();

const platformAuthRateLimit = rateLimit({
  keyPrefix: "platform-auth",
  limit: 20,
  windowSeconds: 60,
  allowAnonymous: true,
});

/* =========================
   PLATFORM AUTH ROUTES
========================= */

router.post(
  "/register",
  platformAuthRateLimit,
  registerPlatform
);

router.post(
  "/login",
  platformAuthRateLimit,
  loginPlatform
);

router.post(
  "/refresh",
  platformAuthRateLimit,
  refreshPlatform
);

router.post(
  "/logout",
  logoutPlatform
);

/* =========================
   CURRENT USER
========================= */

router.get(
  "/me",
  authenticatePlatformUser,
  mePlatform
);

/* =========================
   DELETE PROFILE
========================= */

router.delete(
  "/me",
  authenticatePlatformUser,
  deletePlatform
);

/* =========================
   PASSKEY REGISTER
========================= */

router.post(
  "/passkey/register/options",
  authenticatePlatformUser,
  passkeyRegisterOptions
);

router.post(
  "/passkey/register/verify",
  authenticatePlatformUser,
  passkeyRegisterVerify
);

/* =========================
   PASSKEY LOGIN
========================= */

router.post(
  "/passkey/login/options",
  platformAuthRateLimit,
  passkeyLoginOptions
);

router.post(
  "/passkey/login/verify",
  platformAuthRateLimit,
  passkeyLoginVerify
);

/* =========================
   OAUTH (GOOGLE / GITHUB)
========================= */

router.get("/google", platformAuthRateLimit, googleOAuthStart);
router.get("/google/callback", platformAuthRateLimit, googleOAuthCallback);
router.get("/github", platformAuthRateLimit, githubOAuthStart);
router.get("/github/callback", platformAuthRateLimit, githubOAuthCallback);

export default router;
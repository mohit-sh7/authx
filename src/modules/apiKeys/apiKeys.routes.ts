// src/modules/apiKeys/apiKeys.routes.ts

import { Router } from "express";
import { rateLimit } from "../../middlewares/rateLimit.js";

import {
  authenticatePlatformUser,
} from "../../middlewares/authenticatePlatformUser.js";

import {
  createOrgKey,
  listOrgKeys,
  revokeOrgKey,
} from "./apiKeys.controller.js";

const router = Router();

const apiKeyRateLimit = rateLimit({
  keyPrefix: "api-keys",
  limit: 10,
  windowSeconds: 60,
  allowAnonymous: true,
});

/* =========================
   PLATFORM DASHBOARD
========================= */

router.post(
  "/",
  authenticatePlatformUser,
  apiKeyRateLimit,
  createOrgKey
);

router.get(
  "/",
  authenticatePlatformUser,
  listOrgKeys
);

router.delete(
  "/:keyId",
  authenticatePlatformUser,
  apiKeyRateLimit,
  revokeOrgKey
);

export default router;
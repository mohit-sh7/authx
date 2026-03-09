// src/modules/mfa/mfa.routes.ts

import { Router } from "express";
import {
  sendEmailOtp,
  verifyEmailOtp,
  setupTotp,
  verifyTotp,
  disableMfa,
} from "./mfa.controller.js";

import { authenticateUser } from "../../middlewares/authenticateUser.js";
import { requireMfa } from "../../middlewares/requireMfa.js";

const router = Router();

/**
 * EMAIL MFA
 */
router.post(
  "/email/send",
  authenticateUser,
  sendEmailOtp
);

router.post(
  "/email/verify",
  authenticateUser,
  verifyEmailOtp
);

/**
 * TOTP MFA
 */
router.post(
  "/totp/setup",
  authenticateUser,
  setupTotp
);

router.post(
  "/totp/verify",
  authenticateUser,
  verifyTotp
);

/**
 * Disable MFA (any type)
 */
router.post(
  "/disable",
  authenticateUser,
  requireMfa,
  disableMfa
);

export default router;

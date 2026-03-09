import { Router } from "express";
import {
  listSessions,
  revokeSession,
  revokeOtherSessions,
} from "./sessions.controller.js";
import { listDevices } from "./devices.controller.js";

import { authenticateUser } from "../../middlewares/authenticateUser.js";
import { requireMfa } from "../../middlewares/requireMfa.js";
import { rateLimit } from "../../middlewares/rateLimit.js";

const router = Router();

const sessionMutationRateLimit = rateLimit({
  keyPrefix: "sessions",
  limit: 10,
  windowSeconds: 60,
});

/**
 * All routes require authenticated user
 */
router.use(authenticateUser);

/**
 * GET /sessions
 */
router.get("/", listSessions);

/**
 * GET /sessions/devices
 */
router.get("/devices", listDevices);

/**
 * DELETE /sessions/:sessionId
 * (MFA required)
 */
router.delete(
  "/:sessionId",
  requireMfa,
  sessionMutationRateLimit,
  revokeSession
);

/**
 * DELETE /sessions
 * Revoke all other sessions (MFA required)
 */
router.delete(
  "/",
  requireMfa,
  sessionMutationRateLimit,
  revokeOtherSessions
);

export default router;
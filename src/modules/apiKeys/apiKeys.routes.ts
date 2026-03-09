import { Router } from "express";
import { authenticateUser } from "../../middlewares/authenticateUser.js";
import { requireOrgRole } from "../../middlewares/requireOrgRole.js";
import { requireMfa } from "../../middlewares/requireMfa.js";
import { rateLimit } from "../../middlewares/rateLimit.js";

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
});

router.post(
  "/:orgId",
  authenticateUser,
  requireOrgRole(["owner", "admin"]),
  apiKeyRateLimit,
  createOrgKey
);

router.get(
  "/:orgId",
  authenticateUser,
  requireOrgRole(["owner", "admin"]),
  listOrgKeys
);

router.delete(
  "/:orgId/:keyId",
  authenticateUser,
  requireOrgRole(["owner"]),
  requireMfa,
  apiKeyRateLimit,
  revokeOrgKey
);

export default router;
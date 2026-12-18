import { Router } from "express";
import {
  listSessions,
  revokeSession,
  revokeOtherSessions,
} from "./sessions.controller.js";
import { rateLimit } from "../../middlewares/rateLimit.js";

const router = Router();

const sessionMutationRateLimit = rateLimit({
  keyPrefix: "sessions",
  limit: 10,
  windowSeconds: 60,
});

router.get("/", listSessions);
router.delete("/:sessionId", sessionMutationRateLimit, revokeSession);
router.delete("/", sessionMutationRateLimit, revokeOtherSessions);

export default router;

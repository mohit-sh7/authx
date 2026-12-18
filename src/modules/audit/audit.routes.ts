import { Router } from "express";
import { exportAuditLogs, getAuditLogs } from "./audit.controller.js";
import { rateLimit } from "../../middlewares/rateLimit.js";

const router = Router();

const auditRateLimit = rateLimit({
  keyPrefix: "audit",
  limit: 30,
  windowSeconds: 60,
  allowAnonymous: true,
});

router.get("/export", auditRateLimit, exportAuditLogs);
router.get("/", auditRateLimit, getAuditLogs);

export default router;

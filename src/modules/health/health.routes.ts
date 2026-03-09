// src/modules/health/health.routes.ts

import { Router } from "express";
import { healthService } from "./health.service.js";

const router = Router();

/**
 * GET /health
 * Liveness probe
 */
router.get("/health", async (_req, res) => {
  const result = await healthService.checkHealth();
  res.status(200).json(result);
});

/**
 * GET /ready
 * Readiness probe
 */
router.get("/ready", async (_req, res) => {
  const status = await healthService.checkReadiness();

  const isReady =
    status.database === "ok" &&
    status.redis === "ok";

  res.status(isReady ? 200 : 503).json({
    status: isReady ? "ready" : "not_ready",
    dependencies: status,
  });
});

export default router;
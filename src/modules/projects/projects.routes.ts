// src/modules/projects/projects.routes.ts

import { Router } from "express";
import {
  createProject,
  getPublicConfig,
} from "./projects.controller.js";

import { authenticateUser } from "../../middlewares/authenticateUser.js";
import { authenticateProject } from "../../middlewares/authenticateProject.js";
import { rateLimit } from "../../middlewares/rateLimit.js";

const router = Router();

/**
 * Rate limit project creation
 * (project creation is sensitive)
 */
const projectCreateRateLimit = rateLimit({
  keyPrefix: "projects",
  limit: 5,
  windowSeconds: 60,
});

/**
 * POST /projects
 * Create new project (user-scoped)
 */
router.post(
  "/",
  authenticateUser,
  projectCreateRateLimit,
  createProject
);

/**
 * GET /projects/:projectId/config
 * Public SDK config (no user auth)
 * Uses project public key authentication
 */
router.get(
  "/:projectId/config",
  authenticateProject,
  getPublicConfig
);

export default router;
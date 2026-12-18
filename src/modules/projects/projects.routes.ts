import { Router } from "express";

import {
  listProjects,
  createProject,
  getPublicConfig,
  updateProject,
  updateProjectConfig,
  rotateSecretKey,
  deleteProject,
} from "./projects.controller.js";

import { rateLimit } from "../../middlewares/rateLimit.js";
import { authenticateProject } from "../../middlewares/authenticateProject.js";
import { authenticatePlatformUser } from "../../middlewares/authenticatePlatformUser.js";

const router = Router();

const projectCreateRateLimit =
  rateLimit({
    keyPrefix: "projects",
    limit: 5,
    windowSeconds: 60,
    allowAnonymous: true,
  });

/* =========================
   PLATFORM DASHBOARD
========================= */

router.get(
  "/",
  authenticatePlatformUser,
  listProjects
);

router.post(
  "/",
  authenticatePlatformUser,
  projectCreateRateLimit,
  createProject
);

router.patch(
  "/:id",
  authenticatePlatformUser,
  updateProject
);

router.patch(
  "/:id/config",
  authenticatePlatformUser,
  updateProjectConfig
);

router.post(
  "/:id/rotate-secret",
  authenticatePlatformUser,
  rotateSecretKey
);

router.delete(
  "/:id",
  authenticatePlatformUser,
  deleteProject
);

/* =========================
   SDK PUBLIC CONFIG
========================= */

router.get(
  "/:projectId/config",
  authenticateProject,
  getPublicConfig
);

export default router;
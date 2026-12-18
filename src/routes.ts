// src/routes.ts

import type { Express } from "express";

import { usersRoutes } from "./modules/users/users.routes.js";
import projectsRoutes from "./modules/projects/projects.routes.js";
import orgsRoutes from "./modules/organizations/orgs.routes.js";
import healthRoutes from "./modules/health/health.routes.js";
import mfaRoutes from "./modules/mfa/mfa.routes.js";
import sessionsRoutes from "./modules/sessions/sessions.routes.js";
import auditRoutes from "./modules/audit/audit.routes.js";
import apiKeysRoutes from "./modules/apiKeys/apiKeys.routes.js";
import { webauthnRoutes } from "./modules/webauthn/webauthn.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import tenantOAuthRoutes from "./modules/auth/tenant-oauth.routes.js";
import { verifyJit } from "./modules/auth/auth.controller.js";
import platformAuthRoutes from "./modules/platform-auth/platform-auth.routes.js";
import webhooksRoutes from "./modules/webhooks/webhooks.routes.js";
import { listDevices } from "./modules/sessions/devices.controller.js";

import { authenticateProject } from "./middlewares/authenticateProject.js";
import { authenticateUser } from "./middlewares/authenticateUser.js";
import { authenticatePlatformUser } from "./middlewares/authenticatePlatformUser.js";
import { corsPerProject } from "./middlewares/corsPerProject.js";

export function registerRoutes(app: Express) {
  /* =========================
     PUBLIC
  ========================= */

  app.use("/", healthRoutes);

  /* =========================
     PLATFORM AUTH
  ========================= */

  app.use("/v1/platform/auth", platformAuthRoutes);

  /* =========================
     PLATFORM DASHBOARD
  ========================= */

  app.use("/v1/projects", projectsRoutes);
  app.use("/v1/projects", webhooksRoutes);
  app.use("/v1/users", authenticatePlatformUser, usersRoutes);
  app.use("/v1/sessions", authenticatePlatformUser, sessionsRoutes);
  app.use("/v1/audit", authenticatePlatformUser, auditRoutes);
  app.use("/v1/api-keys", authenticatePlatformUser, apiKeysRoutes);
  app.use("/v1/orgs", authenticatePlatformUser, orgsRoutes);

  /* =========================
     TENANT / SDK ROUTES
  ========================= */

  app.use("/v1/auth/oauth", tenantOAuthRoutes);
  app.use("/v1/auth", authenticateProject, corsPerProject, authRoutes);
  app.post("/v1/sentinel/verify-jit", verifyJit);
  app.use("/v1/webauthn", authenticateProject, corsPerProject, webauthnRoutes);
  app.use(
    "/v1/mfa",
    authenticateProject,
    corsPerProject,
    authenticateUser,
    mfaRoutes
  );
  app.get(
    "/v1/devices",
    authenticateProject,
    corsPerProject,
    authenticateUser,
    listDevices
  );
}

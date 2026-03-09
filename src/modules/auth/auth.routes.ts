// src/modules/auth/auth.routes.ts

import { Router } from "express";
import { login } from "./auth.controller.js";
import { authenticateProject } from "../../middlewares/authenticateProject.js";

const router = Router();

/**
 * Login is project-scoped.
 * Requires x-project-key header.
 */
router.post("/login", authenticateProject, login);

export default router;
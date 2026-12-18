// src/modules/auth/auth.routes.ts

import { Router } from "express";
import {
  login,
  logout,
  refresh,
  registerUser,
  me,
  requestPasswordReset,
  confirmPasswordReset,
  requestMagicLink,
  verifyMagicLink,
  acceptInvite,
  verifyJit,
} from "./auth.controller.js";
import { rateLimit } from "../../middlewares/rateLimit.js";
import { authenticateUser } from "../../middlewares/authenticateUser.js";

const router = Router();

const authRateLimit = rateLimit({
  keyPrefix: "auth",
  limit: 20,
  windowSeconds: 60,
});

router.post("/register", authRateLimit, registerUser);
router.post("/login", authRateLimit, login);
router.post("/refresh", authRateLimit, refresh);
router.post("/logout", authenticateUser, logout);
router.get("/me", authenticateUser, me);
router.post("/password-reset/request", authRateLimit, requestPasswordReset);
router.post("/password-reset/confirm", authRateLimit, confirmPasswordReset);
router.post("/magic-link/request", authRateLimit, requestMagicLink);
router.post("/magic-link/verify", authRateLimit, verifyMagicLink);
router.post("/invites/accept", authenticateUser, acceptInvite);
router.post("/verify-jit", verifyJit);

export default router;

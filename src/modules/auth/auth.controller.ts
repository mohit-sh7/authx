// src/modules/auth/auth.controller.ts

import type { Request, Response } from "express";
import {
  registerSchema,
  loginSchema,
  emailOnlySchema,
  passwordResetConfirmSchema,
  magicLinkVerifySchema,
  acceptInviteSchema,
  verifyJitSchema,
} from "./auth.validators.js";
import {
  register,
  login as loginService,
  refresh as refreshService,
  logout as logoutService,
  getCurrentUser,
  requestPasswordReset as requestPasswordResetService,
  confirmPasswordReset as confirmPasswordResetService,
  requestMagicLink as requestMagicLinkService,
  verifyMagicLink as verifyMagicLinkService,
  acceptOrgInvite as acceptOrgInviteService,
} from "./auth.service.js";
import { env } from "../../config/env.js";
import { verifyJitAuthorization } from "../../services/sentinelAuth.service.js";

function buildDevice(req: Request): { ip: string; userAgent?: string } {
  const ip = req.ip ?? "0.0.0.0";
  const ua = req.headers["user-agent"];

  if (typeof ua === "string") {
    return { ip, userAgent: ua };
  }

  return { ip };
}

function setRefreshCookie(res: Response, token: string) {
  res.cookie("refresh_token", token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

/* ================= REGISTER ================= */

export const registerUser = async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "VALIDATION_ERROR",
    });
  }

  if (!req.project) {
    return res.status(401).json({
      error: "PROJECT_CONTEXT_MISSING",
    });
  }

  const { email, password } = parsed.data;
  const user = await register(req.project, email, password);

  return res.status(201).json({
    status: "USER_REGISTERED",
    userId: user.userId,
  });
};

/* ================= LOGIN ================= */

export const login = async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "VALIDATION_ERROR",
    });
  }

  if (!req.project) {
    return res.status(401).json({
      error: "PROJECT_CONTEXT_MISSING",
    });
  }

  const { identifier, credential } = parsed.data;

  const result = await loginService(
    req.project,
    { identifier, password: credential },
    buildDevice(req)
  );

  setRefreshCookie(res, result.refreshToken);

  return res.status(200).json({
    status: "SESSION_ISSUED",
    accessToken: result.accessToken,
    expiresIn: 900,
    mfaRequired: result.mfaRequired,
  });
};

/* ================= REFRESH ================= */

export const refresh = async (req: Request, res: Response) => {
  if (!req.project) {
    return res.status(401).json({
      error: "PROJECT_CONTEXT_MISSING",
    });
  }

  const token =
    req.cookies?.refresh_token ??
    (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : null);

  if (!token) {
    return res.status(401).json({
      error: "REFRESH_TOKEN_MISSING",
    });
  }

  const result = await refreshService(req.project, token);
  setRefreshCookie(res, result.refreshToken);

  return res.status(200).json({
    status: "SESSION_REFRESHED",
    accessToken: result.accessToken,
    expiresIn: 900,
  });
};

/* ================= LOGOUT ================= */

export const logout = async (req: Request, res: Response) => {
  if (!req.project || !req.sessionId || !req.user) {
    return res.status(401).json({
      error: "UNAUTHORIZED",
    });
  }

  await logoutService(req.project.id, req.sessionId, req.user.id);
  res.clearCookie("refresh_token");

  return res.status(200).json({
    status: "LOGGED_OUT",
  });
};

/* ================= CURRENT USER ================= */

export const me = async (req: Request, res: Response) => {
  if (!req.project || !req.user) {
    return res.status(401).json({ error: "UNAUTHORIZED" });
  }

  const user = await getCurrentUser(req.project.id, req.user.id);
  return res.json({
    user,
    sessionId: req.sessionId ?? null,
    mfaVerified: Boolean(req.mfaVerified),
  });
};

/* ================= PASSWORD RESET ================= */

export const requestPasswordReset = async (req: Request, res: Response) => {
  const parsed = emailOnlySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "VALIDATION_ERROR" });
  }
  if (!req.project) {
    return res.status(401).json({ error: "PROJECT_CONTEXT_MISSING" });
  }

  await requestPasswordResetService(req.project, parsed.data.email);
  return res.json({ status: "PASSWORD_RESET_SENT" });
};

export const confirmPasswordReset = async (req: Request, res: Response) => {
  const parsed = passwordResetConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "VALIDATION_ERROR" });
  }
  if (!req.project) {
    return res.status(401).json({ error: "PROJECT_CONTEXT_MISSING" });
  }

  await confirmPasswordResetService(
    req.project,
    parsed.data.token,
    parsed.data.newPassword
  );
  return res.json({ status: "PASSWORD_RESET_SUCCESS" });
};

/* ================= MAGIC LINK ================= */

export const requestMagicLink = async (req: Request, res: Response) => {
  const parsed = emailOnlySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "VALIDATION_ERROR" });
  }
  if (!req.project) {
    return res.status(401).json({ error: "PROJECT_CONTEXT_MISSING" });
  }

  await requestMagicLinkService(req.project, parsed.data.email);
  return res.json({ status: "MAGIC_LINK_SENT" });
};

export const verifyMagicLink = async (req: Request, res: Response) => {
  const parsed = magicLinkVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "VALIDATION_ERROR" });
  }
  if (!req.project) {
    return res.status(401).json({ error: "PROJECT_CONTEXT_MISSING" });
  }

  const result = await verifyMagicLinkService(
    req.project,
    parsed.data.token,
    buildDevice(req)
  );
  setRefreshCookie(res, result.refreshToken);

  return res.status(200).json({
    status: "SESSION_ISSUED",
    accessToken: result.accessToken,
    expiresIn: result.expiresIn,
    mfaRequired: result.mfaRequired,
  });
};

/* ================= ACCEPT ORG INVITE ================= */

export const acceptInvite = async (req: Request, res: Response) => {
  const parsed = acceptInviteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "VALIDATION_ERROR" });
  }
  if (!req.project || !req.user) {
    return res.status(401).json({ error: "UNAUTHORIZED" });
  }

  const membership = await acceptOrgInviteService(
    req.project.id,
    req.user.id,
    parsed.data.token
  );
  return res.json({
    status: "INVITE_ACCEPTED",
    ...membership,
  });
};

/* ================= SENTINEL JIT RE-VERIFICATION ================= */

export const verifyJit = async (req: Request, res: Response) => {
  const parsed = verifyJitSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: "VALIDATION_ERROR" });
  }

  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : undefined;
  const token = parsed.data.token ?? bearerToken;

  if (!token) {
    return res.status(401).json({ error: "UNAUTHORIZED" });
  }

  const result = await verifyJitAuthorization({
    token,
    requiredRoles: parsed.data.required_roles,
    tenantId: parsed.data.tenant_id,
    projectId: req.project?.id,
  });

  return res.status(200).json(result);
};

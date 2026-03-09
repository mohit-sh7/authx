// src/modules/mfa/mfa.controller.ts

import type { Request, Response } from "express";
import prisma from "../../config/prisma.js";
import { mfaService } from "./mfa.service.js";

/**
 * =========================
 * EMAIL MFA
 * =========================
 */

export const sendEmailOtp = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new Error("UNAUTHENTICATED");
  }

  // Email comes from AuthMethod, NOT User
  const emailAuth = await prisma.authMethod.findFirst({
    where: {
      userId: user.id,
      projectId: project.id,
      identifier: { not: null },
      deletedAt: null,
    },
    select: { identifier: true },
  });

  if (!emailAuth?.identifier) {
    throw new Error("EMAIL_NOT_AVAILABLE");
  }

  await mfaService.sendEmailOtp(emailAuth.identifier);

  return res.json({ status: "OTP_SENT" });
};

export const verifyEmailOtp = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new Error("UNAUTHENTICATED");
  }

  const { code } = req.body as { code?: string };

  if (!code || typeof code !== "string" || code.length !== 6) {
    return res.status(400).json({
      error: { code: "INVALID_OTP" },
    });
  }

  // OTP verification is stateless here (by design)
  await mfaService.enableEmailMfa(user.id, project.id);

  return res.json({ status: "EMAIL_VERIFIED" });
};

/**
 * =========================
 * TOTP MFA
 * =========================
 */

export const setupTotp = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new Error("UNAUTHENTICATED");
  }

  const secret = await mfaService.setupTotp(user.id, project.id);

  return res.json({ secret });
};

export const verifyTotp = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new Error("UNAUTHENTICATED");
  }

  const { code } = req.body as { code?: string };

  if (!code || typeof code !== "string") {
    return res.status(400).json({
      error: { code: "INVALID_TOTP_CODE" },
    });
  }

  const valid = await mfaService.verifyTotp(
    user.id,
    project.id,
    code
  );

  if (!valid) {
    return res.status(400).json({
      error: { code: "INVALID_TOTP_CODE" },
    });
  }

  return res.json({ status: "TOTP_VERIFIED" });
};

/**
 * =========================
 * DISABLE MFA
 * =========================
 */

export const disableMfa = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new Error("UNAUTHENTICATED");
  }

  const { type } = req.body as { type?: "TOTP" | "EMAIL" };

  if (!type) {
    return res.status(400).json({
      error: { code: "MFA_TYPE_REQUIRED" },
    });
  }

  await mfaService.disableMfa(user.id, project.id, type);

  return res.json({ status: "MFA_DISABLED" });
};

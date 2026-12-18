// src/modules/mfa/mfa.controller.ts

import type { Request, Response } from "express";
import prisma from "../../config/prisma.js";
import { mfaService } from "./mfa.service.js";
import { sessionService } from "../../services/session.service.js";
import { tokenService } from "../../services/token.service.js";
import { resolveUserTenantClaims } from "../../services/sentinelAuth.service.js";
import { assertProviderEnabled } from "../projects/projects.config.js";
import { AppError } from "../../shared/errors.js";

async function issueMfaVerifiedToken(
  userId: string,
  projectId: string,
  sessionId: string | undefined
): Promise<string | undefined> {
  if (!sessionId) return undefined;
  await sessionService.markMfaVerified(sessionId);
  const tenantClaims = await resolveUserTenantClaims(userId, projectId);
  return tokenService.createAccessToken({
    sub: userId,
    sessionId,
    projectId,
    ...tenantClaims,
    mfaVerified: true,
  });
}

export const sendEmailOtp = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new AppError("UNAUTHENTICATED", 401);
  }
  assertProviderEnabled(project.authConfig, "emailOtp");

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
    throw new AppError("EMAIL_NOT_AVAILABLE", 400);
  }

  await mfaService.sendEmailOtp(user.id, project.id, emailAuth.identifier);

  return res.json({ status: "OTP_SENT" });
};

export const verifyEmailOtp = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new AppError("UNAUTHENTICATED", 401);
  }
  assertProviderEnabled(project.authConfig, "emailOtp");

  const { code } = req.body as { code?: string };

  if (!code || typeof code !== "string" || !/^\d{6}$/.test(code)) {
    return res.status(400).json({
      error: "INVALID_OTP",
    });
  }

  const verified = await mfaService.verifyEmailOtp(user.id, project.id, code);
  if (!verified) {
    return res.status(400).json({
      error: "INVALID_OTP",
    });
  }

  await mfaService.enableEmailMfa(user.id, project.id);
  const accessToken = await issueMfaVerifiedToken(
    user.id,
    project.id,
    req.sessionId
  );

  return res.json({
    status: "EMAIL_VERIFIED",
    ...(accessToken ? { accessToken, expiresIn: 900 } : {}),
  });
};

export const setupTotp = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new AppError("UNAUTHENTICATED", 401);
  }
  assertProviderEnabled(project.authConfig, "totp");

  const secret = await mfaService.setupTotp(user.id, project.id);
  return res.json({ secret });
};

export const verifyTotp = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new AppError("UNAUTHENTICATED", 401);
  }
  assertProviderEnabled(project.authConfig, "totp");

  const { code } = req.body as { code?: string };

  if (!code || typeof code !== "string") {
    return res.status(400).json({
      error: "INVALID_TOTP_CODE",
    });
  }

  const valid = await mfaService.verifyTotp(user.id, project.id, code);
  if (!valid) {
    return res.status(400).json({
      error: "INVALID_TOTP_CODE",
    });
  }

  const accessToken = await issueMfaVerifiedToken(
    user.id,
    project.id,
    req.sessionId
  );

  return res.json({
    status: "TOTP_VERIFIED",
    ...(accessToken ? { accessToken, expiresIn: 900 } : {}),
  });
};

export const disableMfa = async (req: Request, res: Response) => {
  const user = req.user;
  const project = req.project;

  if (!user || !project) {
    throw new AppError("UNAUTHENTICATED", 401);
  }

  const { type } = req.body as { type?: "TOTP" | "EMAIL" };
  if (type !== "TOTP" && type !== "EMAIL") {
    return res.status(400).json({
      error: "MFA_TYPE_REQUIRED",
    });
  }

  await mfaService.disableMfa(user.id, project.id, type);
  return res.json({ status: "MFA_DISABLED" });
};

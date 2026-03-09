// src/modules/mfa/mfa.service.ts

import prisma from "../../config/prisma.js";
import { createRequire } from "node:module";
import { emailService } from "../../services/email.service.js";
import { auditService } from "../../services/audit.service.js";

// otplib is CommonJS with broken ESM typings
const require = createRequire(import.meta.url);
const { authenticator } = require("otplib");

export const mfaService = {
  /**
   * Check if user has any active MFA method
   */
  async isMfaRequired(userId: string): Promise<boolean> {
    const method = await prisma.mfaMethod.findFirst({
      where: {
        userId,
        deletedAt: null,
      },
      select: { id: true },
    });

    return !!method;
  },

  /**
   * Begin TOTP setup
   */
  async setupTotp(
    userId: string,
    projectId: string
  ): Promise<string> {
    const secret: string = authenticator.generateSecret();

    const existing = await prisma.mfaMethod.findFirst({
      where: {
        userId,
        projectId,
        type: "TOTP",
      },
    });

    if (!existing) {
      await prisma.mfaMethod.create({
        data: {
          userId,
          projectId,
          type: "TOTP",
          secret,
        },
      });
    } else {
      await prisma.mfaMethod.update({
        where: { id: existing.id },
        data: {
          secret,
          deletedAt: null,
        },
      });
    }

    return secret;
  },

  /**
   * Verify TOTP
   */
  async verifyTotp(
    userId: string,
    projectId: string,
    code: string
  ): Promise<boolean> {
    const record = await prisma.mfaMethod.findFirst({
      where: {
        userId,
        projectId,
        type: "TOTP",
        deletedAt: null,
      },
    });

    if (!record) return false;

    const isValid = authenticator.verify({
      token: code,
      secret: record.secret,
    });

    if (isValid) {
      await auditService.log({
        projectId,
        userId,
        event: "MFA_VERIFIED",
      });
    }

    return isValid;
  },

  /**
   * Send Email OTP
   */
  async sendEmailOtp(email: string): Promise<string> {
    const code = Math.floor(
      100000 + Math.random() * 900000
    ).toString();

    await emailService.sendOtp(email, code);

    return code;
  },

  /**
   * Enable Email MFA
   */
  async enableEmailMfa(
    userId: string,
    projectId: string
  ): Promise<void> {
    const existing = await prisma.mfaMethod.findFirst({
      where: {
        userId,
        projectId,
        type: "EMAIL",
      },
    });

    if (!existing) {
      await prisma.mfaMethod.create({
        data: {
          userId,
          projectId,
          type: "EMAIL",
          secret: "EMAIL",
        },
      });
    } else {
      await prisma.mfaMethod.update({
        where: { id: existing.id },
        data: {
          deletedAt: null,
        },
      });
    }

    await auditService.log({
      projectId,
      userId,
      event: "MFA_ENABLED",
    });
  },

  /**
   * Disable MFA
   */
  async disableMfa(
    userId: string,
    projectId: string,
    type: "TOTP" | "EMAIL"
  ): Promise<void> {
    await prisma.mfaMethod.updateMany({
      where: {
        userId,
        projectId,
        type,
        deletedAt: null,
      },
      data: {
        deletedAt: new Date(),
      },
    });

    await auditService.log({
      projectId,
      userId,
      event: "MFA_DISABLED",
    });
  },
};
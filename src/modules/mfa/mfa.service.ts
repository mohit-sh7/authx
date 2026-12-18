// src/modules/mfa/mfa.service.ts

import crypto from "node:crypto";
import prisma from "../../config/prisma.js";
import { redis } from "../../config/redis.js";
import { emailService } from "../../services/email.service.js";
import { auditService } from "../../services/audit.service.js";
import {
  sha256,
  timingSafeEqual,
  encryptSecret,
  decryptSecret,
} from "../../shared/crypto/index.js";
import { authenticator } from "otplib";

const EMAIL_OTP_TTL_SECONDS = 600;

function emailOtpKey(projectId: string, userId: string): string {
  return `mfa:email-otp:${projectId}:${userId}`;
}

export const mfaService = {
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

  async setupTotp(userId: string, projectId: string) {
    const secret = authenticator.generateSecret();
    const encryptedSecret = encryptSecret(secret);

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
          secret: encryptedSecret,
        },
      });
    } else {
      await prisma.mfaMethod.update({
        where: { id: existing.id },
        data: {
          secret: encryptedSecret,
          deletedAt: null,
        },
      });
    }

    const otpauth = authenticator.keyuri(userId, "AuthX", secret);

    await auditService.log({
      projectId,
      userId,
      event: "MFA_ENABLED",
      metadata: { type: "TOTP" },
    });

    return {
      secret,
      otpauth,
    };
  },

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

    const secret = decryptSecret(record.secret);
    const valid = authenticator.verify({
      token: code,
      secret,
    });

    if (valid) {
      await auditService.log({
        projectId,
        userId,
        event: "MFA_VERIFIED",
        metadata: { type: "TOTP" },
      });
    }

    return valid;
  },

  async sendEmailOtp(
    userId: string,
    projectId: string,
    email: string
  ): Promise<void> {
    const code = crypto.randomInt(100000, 1000000).toString();
    await redis.set(
      emailOtpKey(projectId, userId),
      sha256(code),
      "EX",
      EMAIL_OTP_TTL_SECONDS
    );
    await emailService.sendOtp(email, code);
  },

  async verifyEmailOtp(
    userId: string,
    projectId: string,
    code: string
  ): Promise<boolean> {
    const key = emailOtpKey(projectId, userId);
    const storedHash = await redis.get(key);
    if (!storedHash) return false;

    const valid = timingSafeEqual(sha256(code), storedHash);
    if (!valid) return false;

    await redis.del(key);
    return true;
  },

  async enableEmailMfa(userId: string, projectId: string) {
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
        data: { deletedAt: null },
      });
    }

    await auditService.log({
      projectId,
      userId,
      event: "MFA_VERIFIED",
      metadata: { type: "EMAIL" },
    });
  },

  async disableMfa(
    userId: string,
    projectId: string,
    type: "TOTP" | "EMAIL"
  ) {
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
      metadata: { type },
    });
  },
};

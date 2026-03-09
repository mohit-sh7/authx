// src/services/session.service.ts
import prisma from "../config/prisma.js";
import { addDays } from "date-fns";
import { SessionStatus } from "@prisma/client";

export const sessionService = {
  async create(params: {
    userId: string;
    projectId: string;
    ipAddress?: string;
    userAgent?: string;
    ttlDays: number;
  }) {
    return prisma.session.create({
      data: {
        userId: params.userId,
        projectId: params.projectId,
        status: SessionStatus.ACTIVE,
        expiresAt: addDays(new Date(), params.ttlDays),
        ...(params.ipAddress && { ipAddress: params.ipAddress }),
        ...(params.userAgent && { userAgent: params.userAgent }),
      },
    });
  },

  async revoke(sessionId: string, projectId: string) {
    await prisma.session.updateMany({
      where: { id: sessionId, projectId },
      data: { status: SessionStatus.REVOKED },
    });
  },

  async revokeAll(userId: string, projectId: string) {
    await prisma.session.updateMany({
      where: {
        userId,
        projectId,
        status: SessionStatus.ACTIVE,
      },
      data: { status: SessionStatus.REVOKED },
    });
  },

  async getActive(sessionId: string, projectId: string) {
    return prisma.session.findFirst({
      where: {
        id: sessionId,
        projectId,
        status: SessionStatus.ACTIVE,
      },
    });
  },
};

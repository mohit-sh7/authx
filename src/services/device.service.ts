// src/services/device.service.ts
// Fix #10: Delegates revocation to sessionService to avoid duplicated logic.
import { sessionService } from "./session.service.js";
import prisma from "../config/prisma.js";

export const deviceService = {
  async list(userId: string, projectId: string) {
    return prisma.session.findMany({
      where: {
        userId,
        projectId,
        status: "ACTIVE",
      },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async revokeSession(
    sessionId: string,
    userId: string,
    projectId: string
  ) {
    // Verify the session belongs to this user before revoking
    const session = await prisma.session.findFirst({
      where: { id: sessionId, userId, projectId },
    });

    if (!session) {
      throw new Error("SESSION_NOT_FOUND");
    }

    return sessionService.revoke(sessionId, projectId);
  },

  async revokeAll(userId: string, projectId: string) {
    return sessionService.revokeAll(userId, projectId);
  },
};
import prisma from "../../config/prisma.js";

export const sessionsService = {
  /**
   * List active sessions for user
   */
  async listUserSessions(userId: string) {
    return prisma.session.findMany({
      where: {
        userId,
        status: "ACTIVE",
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  /**
   * Revoke a single session
   */
  async revokeSession(sessionId: string, userId: string) {
    const result = await prisma.session.updateMany({
      where: {
        id: sessionId,
        userId,
        status: "ACTIVE",
      },
      data: {
        status: "REVOKED",
      },
    });

    if (result.count === 0) {
      throw new Error("SESSION_NOT_FOUND");
    }
  },

  /**
   * Revoke all sessions except the current one
   */
  async revokeAll(userId: string, exceptSessionId?: string) {
    await prisma.session.updateMany({
      where: {
        userId,
        status: "ACTIVE",
        ...(exceptSessionId
          ? { id: { not: exceptSessionId } }
          : {}),
      },
      data: {
        status: "REVOKED",
      },
    });
  },
};
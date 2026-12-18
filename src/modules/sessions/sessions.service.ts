// src/modules/sessions/sessions.service.ts

import prisma from "../../config/prisma.js";

export const sessionsService =
{
  /* =========================
     OLD TENANT METHODS
  ========================= */

  async listUserSessions(
    userId: string
  ) {
    return prisma.session.findMany(
      {
        where: {
          userId,
          status:
            "ACTIVE",
          expiresAt: {
            gt: new Date(),
          },
        },
        orderBy: {
          createdAt:
            "desc",
        },
      }
    );
  },

  async revokeSession(
    sessionId: string,
    userId: string
  ) {
    const result =
      await prisma.session.updateMany(
        {
          where: {
            id: sessionId,
            userId,
            status:
              "ACTIVE",
          },
          data: {
            status:
              "REVOKED",
          },
        }
      );

    if (
      result.count === 0
    ) {
      throw new Error(
        "SESSION_NOT_FOUND"
      );
    }
  },

  async revokeAll(
    userId: string,
    exceptSessionId?: string
  ) {
    await prisma.session.updateMany(
      {
        where: {
          userId,
          status:
            "ACTIVE",
          ...(exceptSessionId
            ? {
                id: {
                  not: exceptSessionId,
                },
              }
            : {}),
        },
        data: {
          status:
            "REVOKED",
        },
      }
    );
  },

  /* =========================
     NEW PLATFORM METHODS
  ========================= */

  async listProjectSessions(
    projectId: string
  ) {
    return prisma.session.findMany(
      {
        where: {
          projectId,
        },
        orderBy: {
          createdAt:
            "desc",
        },
      }
    );
  },

  async revokeProjectSession(
    sessionId: string,
    projectId: string
  ) {
    const result =
      await prisma.session.updateMany(
        {
          where: {
            id: sessionId,
            projectId,
            status:
              "ACTIVE",
          },
          data: {
            status:
              "REVOKED",
          },
        }
      );

    if (
      result.count === 0
    ) {
      throw new Error(
        "SESSION_NOT_FOUND"
      );
    }
  },

  async revokeAllProjectSessions(
    projectId: string
  ) {
    await prisma.session.updateMany(
      {
        where: {
          projectId,
          status:
            "ACTIVE",
        },
        data: {
          status:
            "REVOKED",
        },
      }
    );
  },
};
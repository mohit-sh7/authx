// src/middlewares/requireOrgRole.ts
import { Request, Response, NextFunction } from "express";
import prisma from "../config/prisma.js";

export function requireOrgRole(
  allowed: Array<"owner" | "admin" | "approver" | "analyst" | "member" | "viewer">
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const orgId = req.organization?.id;
    const userId = req.user?.id;

    if (!orgId || !userId) {
      return res.status(403).json({ error: "ORG_CONTEXT_REQUIRED" });
    }

    const membership = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId,
          organizationId: orgId,
        },
      },
    });

    if (!membership || !allowed.includes(membership.role as any)) {
      return res.status(403).json({ error: "INSUFFICIENT_ROLE" });
    }

    next();
  };
}
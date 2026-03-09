import { Request, Response, NextFunction } from "express";
import prisma from "../config/prisma.js";

/**
 * Resolves organization context and attaches it to req.organization
 *
 * Priority:
 * 1. Route param :orgId
 * 2. Header x-org-id
 */
export async function resolveOrganization(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const project = req.project;
    const user = req.user;

    if (!project || !user) {
      return res.status(401).json({
        error: "UNAUTHENTICATED",
      });
    }

    const orgId =
      (req.params.orgId as string | undefined) ||
      (req.headers["x-org-id"] as string | undefined);

    if (!orgId) {
      return res.status(400).json({
        error: "ORG_ID_REQUIRED",
      });
    }

    // Fetch organization within current project
    const organization = await prisma.organization.findFirst({
      where: {
        id: orgId,
        projectId: project.id,
        deletedAt: null,
      },
    });

    if (!organization) {
      return res.status(404).json({
        error: "ORGANIZATION_NOT_FOUND",
      });
    }

    // Ensure user is member of this organization
    const membership = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: orgId,
        },
      },
    });

    if (!membership) {
      return res.status(403).json({
        error: "NOT_ORG_MEMBER",
      });
    }

    // Attach context
    req.organization = organization;

    next();
  } catch (err) {
    next(err);
  }
}
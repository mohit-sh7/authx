import prisma from "../config/prisma.js";
import { AppError } from "../shared/errors.js";

/**
 * Verifies that a project exists, is not deleted, and is owned by the given platform user.
 */
export async function assertProjectOwnership(
  projectId: string,
  platformUserId: string
) {
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      deletedAt: null,
    },
  });

  if (!project) {
    throw new AppError("PROJECT_NOT_FOUND", 404);
  }

  if (project.ownerId !== platformUserId) {
    throw new AppError("FORBIDDEN", 403);
  }

  return project;
}

/**
 * Verifies that an organization exists, is not deleted, belongs to an active project
 * owned by the given platform user, and optionally matches expectedProjectId.
 */
export async function assertOrgOwnership(
  orgId: string,
  platformUserId: string,
  expectedProjectId?: string
) {
  const org = await prisma.organization.findFirst({
    where: {
      id: orgId,
      deletedAt: null,
      project: { deletedAt: null },
    },
    include: { project: true },
  });

  if (!org) {
    throw new AppError("ORGANIZATION_NOT_FOUND", 404);
  }

  if (expectedProjectId && org.projectId !== expectedProjectId) {
    throw new AppError("ORGANIZATION_NOT_FOUND", 404);
  }

  if (org.project.ownerId !== platformUserId) {
    throw new AppError("FORBIDDEN", 403);
  }

  return org;
}

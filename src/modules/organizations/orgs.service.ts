// src/modules/organizations/orgs.service.ts

import prisma from "../../config/prisma.js";
import type { Project, User } from "@prisma/client";

export const orgsService = {
  /**
   * Create organization and owner membership
   */
  async createOrganization(
    project: Project,
    actor: User,
    name: string
  ) {
    const organization = await prisma.organization.create({
      data: {
        projectId: project.id,
        name,
        memberships: {
          create: {
            userId: actor.id,
            role: "OWNER",
          },
        },
      },
    });

    return organization;
  },

  /**
   * List organizations user belongs to (scoped to project)
   */
  async listOrganizations(project: Project, user: User) {
    const memberships = await prisma.membership.findMany({
      where: {
        userId: user.id,
        organization: {
          projectId: project.id,
          deletedAt: null,
        },
      },
      include: {
        organization: true,
      },
    });

    return memberships.map((m) => m.organization);
  },

  /**
   * Get single organization (membership enforced)
   */
  async getOrganization(
    project: Project,
    user: User,
    orgId: string
  ) {
    const membership = await prisma.membership.findFirst({
      where: {
        userId: user.id,
        organizationId: orgId,
        organization: {
          projectId: project.id,
          deletedAt: null,
        },
      },
      include: {
        organization: true,
      },
    });

    if (!membership) {
      throw new Error("ORG_NOT_FOUND");
    }

    return membership.organization;
  },
};

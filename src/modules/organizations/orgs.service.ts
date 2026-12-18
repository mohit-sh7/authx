// src/modules/organizations/orgs.service.ts

import prisma from "../../config/prisma.js";
import type { Project, User } from "@prisma/client";
import { AppError } from "../../shared/errors.js";

export const orgsService = {
  async createOrganization(project: Project, actor: User, name: string) {
    return prisma.organization.create({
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
  },

  async listOrganizations(project: Project, user: User) {
    const memberships = await prisma.membership.findMany({
      where: {
        userId: user.id,
        organization: {
          projectId: project.id,
          deletedAt: null,
        },
      },
      include: { organization: true },
      orderBy: { createdAt: "desc" },
    });

    return memberships.map((m) => m.organization);
  },

  async getOrganization(project: Project, user: User, orgId: string) {
    const membership = await prisma.membership.findFirst({
      where: {
        userId: user.id,
        organizationId: orgId,
        organization: {
          projectId: project.id,
          deletedAt: null,
        },
      },
      include: { organization: true },
    });

    if (!membership) {
      throw new AppError("ORG_NOT_FOUND", 404);
    }

    return membership.organization;
  },

  async getMembers(project: Project, user: User, orgId: string) {
    await this.getOrganization(project, user, orgId);

    const members = await prisma.membership.findMany({
      where: { organizationId: orgId },
      include: {
        user: {
          include: {
            authMethods: {
              where: { deletedAt: null },
              select: { identifier: true },
              take: 1,
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return members.map((member) => ({
      id: member.userId,
      email: member.user.authMethods[0]?.identifier || "",
      role: String(member.role).toLowerCase(),
      joinedAt: member.createdAt,
    }));
  },

  async getApiKeys(project: Project, user: User, orgId: string) {
    await this.getOrganization(project, user, orgId);

    return prisma.apiKey.findMany({
      where: {
        projectId: project.id,
        orgId,
        revokedAt: null,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        prefix: true,
        scopes: true,
        createdAt: true,
      },
    });
  },
};

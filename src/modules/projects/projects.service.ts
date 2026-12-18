// src/modules/projects/projects.service.ts

import prisma from "../../config/prisma.js";
import { apiKeyService } from "../../services/apiKey.service.js";
import { AppError } from "../../shared/errors.js";
import type { Prisma, Project } from "@prisma/client";
import type { CreateProjectDto } from "./projects.types.js";
import {
  DEFAULT_AUTH_CONFIG,
  DEFAULT_UI_CONFIG,
  mergeAuthConfig,
  mergeUiConfig,
  toPublicProjectConfig,
  type UpdateProjectConfigInput,
} from "./projects.config.js";

export const projectService = {
  async createProject(
    platformUserId: string,
    data: CreateProjectDto
  ): Promise<{
    project: Project;
    keys: {
      publicKey: string;
      secretKey: string;
    };
  }> {
    const publicKey = apiKeyService.generateRawKey("pk_live");
    const secretKey = apiKeyService.generateRawKey("sk_live");

    const publicKeyHash = apiKeyService.hashKey(publicKey);
    const secretKeyHash = apiKeyService.hashKey(secretKey);

    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          ownerId: platformUserId,
          name: data.name.trim(),
          publicKeyHash,
          secretKeyHash,
          allowedOrigins: data.allowedOrigins ?? [],
          authConfig: DEFAULT_AUTH_CONFIG as unknown as Prisma.InputJsonValue,
          uiConfig: DEFAULT_UI_CONFIG as unknown as Prisma.InputJsonValue,
        },
      });

      await tx.apiKey.createMany({
        data: [
          {
            projectId: created.id,
            type: "PROJECT_PUBLIC",
            keyHash: publicKeyHash,
            prefix: publicKey.slice(0, 12),
          },
          {
            projectId: created.id,
            type: "PROJECT_SECRET",
            keyHash: secretKeyHash,
            prefix: secretKey.slice(0, 12),
          },
        ],
      });

      await tx.organization.create({
        data: {
          name: `${created.name} Default Org`,
          projectId: created.id,
        },
      });

      return created;
    });

    return {
      project,
      keys: {
        publicKey,
        secretKey,
      },
    };
  },

  async rotateSecretKey(projectId: string, platformUserId: string) {
    const existing = await prisma.project.findFirst({
      where: {
        id: projectId,
        ownerId: platformUserId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new AppError("PROJECT_NOT_FOUND", 404);
    }

    const secretKey = apiKeyService.generateRawKey("sk_live");
    const secretKeyHash = apiKeyService.hashKey(secretKey);

    await prisma.$transaction(async (tx) => {
      await tx.apiKey.updateMany({
        where: {
          projectId,
          type: "PROJECT_SECRET",
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });

      await tx.apiKey.create({
        data: {
          projectId,
          type: "PROJECT_SECRET",
          keyHash: secretKeyHash,
          prefix: secretKey.slice(0, 12),
        },
      });

      await tx.project.update({
        where: { id: projectId },
        data: { secretKeyHash },
      });
    });

    return secretKey;
  },

  async updateProjectConfig(
    projectId: string,
    platformUserId: string,
    input: UpdateProjectConfigInput
  ) {
    const existing = await prisma.project.findFirst({
      where: {
        id: projectId,
        ownerId: platformUserId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new AppError("PROJECT_NOT_FOUND", 404);
    }

    const nextAuthConfig = mergeAuthConfig(existing.authConfig, input.authConfig);
    const nextUiConfig = mergeUiConfig(existing.uiConfig, input.uiConfig);

    const updated = await prisma.project.update({
      where: { id: projectId },
      data: {
        authConfig: nextAuthConfig as unknown as Prisma.InputJsonValue,
        uiConfig: nextUiConfig as unknown as Prisma.InputJsonValue,
      },
      select: {
        id: true,
        name: true,
        allowedOrigins: true,
        authConfig: true,
        uiConfig: true,
      },
    });

    return toPublicProjectConfig(updated);
  },

  async getProjectPublicConfig(projectId: string) {
    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        allowedOrigins: true,
        authConfig: true,
        uiConfig: true,
      },
    });

    if (!project) {
      throw new AppError("PROJECT_NOT_FOUND", 404);
    }

    return toPublicProjectConfig(project);
  },
};

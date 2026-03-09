// src/modules/projects/projects.service.ts
import prisma from "../../config/prisma.js";
import crypto from "crypto";
import type { Project } from "@prisma/client";
import type { CreateProjectDto } from "./projects.types.js";

export const projectService = {
  async createProject(
    userId: string,
    data: CreateProjectDto
  ): Promise<{
    project: Project;
    keys: { publicKey: string; secretKey: string };
  }> {
    // 🔑 Generate API keys
    const publicKey = `pk_${crypto.randomBytes(16).toString("hex")}`;
    const secretKey = `sk_${crypto.randomBytes(32).toString("hex")}`;

    const publicKeyHash = crypto
      .createHash("sha256")
      .update(publicKey)
      .digest("hex");

    const secretKeyHash = crypto
      .createHash("sha256")
      .update(secretKey)
      .digest("hex");

    // 1️⃣ Create Project
    const project = await prisma.project.create({
      data: {
        name: data.name,
        publicKeyHash,
        secretKeyHash,
        allowedOrigins: data.allowedOrigins ?? [],
      },
    });

    // 2️⃣ Create Default Organization
    const organization = await prisma.organization.create({
      data: {
        name: `${data.name} Default Org`,
        projectId: project.id,
      },
    });

    // 3️⃣ Create Membership (OWNER)
    await prisma.membership.create({
      data: {
        userId,
        organizationId: organization.id,
        role: "OWNER",
      },
    });

    return {
      project,
      keys: {
        publicKey,
        secretKey, // 🚨 shown only once
      },
    };
  },

  async getProjectPublicConfig(projectId: string) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
        name: true,
        allowedOrigins: true,
      },
    });

    if (!project) {
      throw new Error("PROJECT_NOT_FOUND");
    }

    return project;
  },
};

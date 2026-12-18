import type { Request, Response, NextFunction } from "express";
import prisma from "../../config/prisma.js";
import { projectService } from "./projects.service.js";
import {
  toPublicProjectConfig,
  updateProjectConfigSchema,
} from "./projects.config.js";
import type { CreateProjectDto } from "./projects.types.js";

/* =========================
   GET /v1/projects
========================= */

export const listProjects = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.platformUser;
    if (!user) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const projects = await prisma.project.findMany({
      where: {
        deletedAt: null,
        ownerId: user.id,
      },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      projects: projects.map((project) => ({
        id: project.id,
        name: project.name,
        publicKey: "Hidden",
        secretKey: undefined,
        allowedOrigins: Array.isArray(project.allowedOrigins)
          ? project.allowedOrigins
          : [],
        createdAt: project.createdAt,
        environment: "development",
        config: toPublicProjectConfig(project),
      })),
    });
  } catch (error) {
    next(error);
  }
};

/* =========================
   POST /v1/projects
========================= */

export const createProject = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.platformUser;
    if (!user) {
      return res.status(401).json({ error: { code: "UNAUTHENTICATED" } });
    }

    const data = req.body as CreateProjectDto;
    if (!data.name || typeof data.name !== "string" || !data.name.trim()) {
      return res.status(400).json({
        error: { code: "INVALID_PROJECT_NAME" },
      });
    }

    const { project, keys } = await projectService.createProject(user.id, data);

    return res.status(201).json({
      message: "Project created successfully",
      data: {
        id: project.id,
        name: project.name,
        apiKeys: {
          publicKey: keys.publicKey,
          secretKey: keys.secretKey,
        },
        sdkConfigUrl: `/v1/projects/${project.id}/config`,
      },
    });
  } catch (error) {
    next(error);
  }
};

/* =========================
   PATCH /v1/projects/:id
========================= */

export const updateProject = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.platformUser;
    if (!user) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const id = String(req.params.id || "");
    const existing = await prisma.project.findFirst({
      where: { id, ownerId: user.id, deletedAt: null },
    });

    if (!existing) {
      return res.status(404).json({ error: "PROJECT_NOT_FOUND" });
    }

    const { name, allowedOrigins } = req.body;

    await prisma.project.update({
      where: { id },
      data: {
        ...(typeof name === "string" && name.trim() ? { name: name.trim() } : {}),
        ...(Array.isArray(allowedOrigins)
          ? {
              allowedOrigins: allowedOrigins.filter(
                (o): o is string => typeof o === "string"
              ),
            }
          : {}),
      },
    });

    return res.status(200).json({ status: "PROJECT_UPDATED" });
  } catch (error) {
    next(error);
  }
};

/* =========================
   POST /v1/projects/:id/rotate-secret
========================= */

export const rotateSecretKey = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.platformUser;
    if (!user) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const id = String(req.params.id || "");
    const secretKey = await projectService.rotateSecretKey(id, user.id);

    return res.status(200).json({ secret: secretKey });
  } catch (error) {
    next(error);
  }
};

/* =========================
   DELETE /v1/projects/:id
========================= */

export const deleteProject = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.platformUser;
    if (!user) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const id = String(req.params.id || "");
    const existing = await prisma.project.findFirst({
      where: { id, ownerId: user.id, deletedAt: null },
    });

    if (!existing) {
      return res.status(404).json({ error: "PROJECT_NOT_FOUND" });
    }

    await prisma.$transaction([
      prisma.apiKey.updateMany({
        where: { projectId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      prisma.project.update({
        where: { id },
        data: { deletedAt: new Date() },
      }),
    ]);

    return res.status(200).json({ status: "PROJECT_DELETED" });
  } catch (error) {
    next(error);
  }
};

/* =========================
   GET /v1/projects/:projectId/config
========================= */

export const getPublicConfig = async (
  req: Request<{ projectId: string }>,
  res: Response,
  next: NextFunction
) => {
  try {
    const { projectId } = req.params;

    if (!projectId) {
      return res.status(400).json({
        error: { code: "PROJECT_ID_REQUIRED" },
      });
    }

    if (!req.project || req.project.id !== projectId) {
      return res.status(403).json({
        error: { code: "FORBIDDEN" },
      });
    }

    const config = await projectService.getProjectPublicConfig(projectId);
    return res.status(200).json(config);
  } catch (error) {
    next(error);
  }
};

/* =========================
   PATCH /v1/projects/:id/config
========================= */

export const updateProjectConfig = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.platformUser;
    if (!user) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const parsed = updateProjectConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "VALIDATION_ERROR" });
    }

    const id = String(req.params.id || "");
    const config = await projectService.updateProjectConfig(
      id,
      user.id,
      parsed.data
    );

    return res.status(200).json({ status: "PROJECT_CONFIG_UPDATED", config });
  } catch (error) {
    next(error);
  }
};

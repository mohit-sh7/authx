// src/modules/projects/projects.controller.ts

import type { Request, Response, NextFunction } from "express";
import { projectService } from "./projects.service.js";
import type { CreateProjectDto } from "./projects.types.js";

export const createProject = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const user = req.user;

    if (!user) {
      throw new Error("UNAUTHENTICATED");
    }

    const data = req.body as CreateProjectDto;

    // Basic validation
    if (!data.name || typeof data.name !== "string") {
      return res.status(400).json({
        error: { code: "INVALID_PROJECT_NAME" },
      });
    }

    const { project, keys } = await projectService.createProject(
      user.id,
      data
    );

    return res.status(201).json({
      message: "Project created successfully.",
      data: {
        id: project.id,
        name: project.name,
        apiKeys: {
          publicKey: keys.publicKey,
          secretKey: keys.secretKey, // 🚨 Shown only once
        },
        sdkConfigUrl: `/v1/projects/${project.id}/config`,
      },
    });
  } catch (error) {
    next(error);
  }
};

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

    const config = await projectService.getProjectPublicConfig(
      projectId
    );

    return res.status(200).json(config);
  } catch (error) {
    next(error);
  }
};

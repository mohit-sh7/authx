// src/modules/organizations/orgs.controller.ts

import type { Request, Response } from "express";
import { orgsService } from "./orgs.service.js";

export const createOrganization = async (req: Request, res: Response) => {
  const project = req.project;
  const user = req.user;

  if (!project || !user) {
    throw new Error("UNAUTHENTICATED");
  }

  const { name } = req.body as { name?: string };

  if (!name || typeof name !== "string") {
    return res.status(400).json({
      error: { code: "INVALID_ORG_NAME" },
    });
  }

  const org = await orgsService.createOrganization(
    project,
    user,
    name
  );

  return res.status(201).json({
    id: org.id,
    name: org.name,
    createdAt: org.createdAt,
  });
};

export const listOrganizations = async (req: Request, res: Response) => {
  const project = req.project;
  const user = req.user;

  if (!project || !user) {
    throw new Error("UNAUTHENTICATED");
  }

  const organizations = await orgsService.listOrganizations(
    project,
    user
  );

  return res.json({
    organizations: organizations.map((org) => ({
      id: org.id,
      name: org.name,
      createdAt: org.createdAt,
    })),
  });
};

export const getOrganization = async (
  req: Request<{ orgId: string }>,
  res: Response
) => {
  const project = req.project;
  const user = req.user;

  if (!project || !user) {
    throw new Error("UNAUTHENTICATED");
  }

  const { orgId } = req.params;

  if (!orgId) {
    return res.status(400).json({
      error: { code: "ORG_ID_REQUIRED" },
    });
  }

  const org = await orgsService.getOrganization(
    project,
    user,
    orgId
  );

  return res.json({
    id: org.id,
    name: org.name,
    createdAt: org.createdAt,
  });
};

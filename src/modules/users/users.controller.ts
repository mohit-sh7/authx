// src/modules/users/users.controller.ts

import type { Request, Response, NextFunction } from "express";
import { UsersService } from "./users.service.js";
import { assertProjectOwnership } from "../../services/authorization.service.js";

const usersService = new UsersService();

function resolveProjectId(req: Request): unknown {
  return req.body?.projectId ?? req.query?.projectId;
}

export class UsersController {
  async createUser(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = req.platformUser;
      if (!actor) {
        return res.status(401).json({ error: "UNAUTHENTICATED" });
      }

      const { projectId, email, password } = req.body;
      if (typeof projectId !== "string" || !projectId) {
        return res.status(400).json({ error: "PROJECT_ID_REQUIRED" });
      }

      await assertProjectOwnership(projectId, actor.id);

      const user = await usersService.createUser({
        projectId,
        email,
        password,
      });

      return res.status(201).json({ user });
    } catch (err) {
      next(err);
    }
  }

  async listUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = req.platformUser;
      if (!actor) {
        return res.status(401).json({ error: "UNAUTHENTICATED" });
      }

      const projectId = req.query.projectId;
      if (typeof projectId !== "string" || !projectId) {
        return res.status(400).json({ error: "PROJECT_ID_REQUIRED" });
      }

      await assertProjectOwnership(projectId, actor.id);

      const rawLimit = Number(req.query.limit ?? 20);
      const limit = Number.isNaN(rawLimit) ? 20 : rawLimit;
      const rawCursor = req.query.cursor;
      const includeDeleted = req.query.includeDeleted === "true";
      const cursor = typeof rawCursor === "string" ? rawCursor : undefined;

      const users = await usersService.listUsers(projectId, {
        limit,
        ...(cursor ? { cursor } : {}),
        ...(includeDeleted ? { includeDeleted } : {}),
      });

      return res.json({ users });
    } catch (err) {
      next(err);
    }
  }

  async getUser(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = req.platformUser;
      if (!actor) {
        return res.status(401).json({ error: "UNAUTHENTICATED" });
      }

      const projectId = req.query.projectId;
      const rawUserId = req.params.userId;

      if (typeof projectId !== "string" || typeof rawUserId !== "string") {
        return res.status(400).json({
          error: "PROJECT_ID_AND_USER_ID_REQUIRED",
        });
      }

      await assertProjectOwnership(projectId, actor.id);
      const user = await usersService.getUserById(projectId, rawUserId);

      return res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  }

  async disableUser(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = req.platformUser;
      if (!actor) {
        return res.status(401).json({ error: "UNAUTHENTICATED" });
      }

      const projectId = resolveProjectId(req);
      const rawUserId = req.params.userId;

      if (typeof projectId !== "string" || typeof rawUserId !== "string") {
        return res.status(400).json({
          error: "PROJECT_ID_AND_USER_ID_REQUIRED",
        });
      }

      await assertProjectOwnership(projectId, actor.id);
      await usersService.toggleUserStatus(projectId, rawUserId, false);

      return res.status(204).send();
    } catch (err) {
      next(err);
    }
  }

  async enableUser(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = req.platformUser;
      if (!actor) {
        return res.status(401).json({ error: "UNAUTHENTICATED" });
      }

      const projectId = resolveProjectId(req);
      const rawUserId = req.params.userId;

      if (typeof projectId !== "string" || typeof rawUserId !== "string") {
        return res.status(400).json({
          error: "PROJECT_ID_AND_USER_ID_REQUIRED",
        });
      }

      await assertProjectOwnership(projectId, actor.id);
      await usersService.toggleUserStatus(projectId, rawUserId, true);

      return res.status(204).send();
    } catch (err) {
      next(err);
    }
  }

  async deleteUser(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = req.platformUser;
      if (!actor) {
        return res.status(401).json({ error: "UNAUTHENTICATED" });
      }

      const projectId = resolveProjectId(req);
      const rawUserId = req.params.userId;

      if (typeof projectId !== "string" || typeof rawUserId !== "string") {
        return res.status(400).json({
          error: "PROJECT_ID_AND_USER_ID_REQUIRED",
        });
      }

      await assertProjectOwnership(projectId, actor.id);
      await usersService.softDeleteUser(projectId, rawUserId);

      return res.status(204).send();
    } catch (err) {
      next(err);
    }
  }
}

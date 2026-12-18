import type { NextFunction, Request, Response } from "express";
import { webhookService } from "./webhooks.service.js";
import { assertProjectOwnership } from "../../services/authorization.service.js";
import { AppError } from "../../shared/errors.js";

function getParam(value: string | string[] | undefined): string {
  if (value === undefined || value === null) {
    throw new AppError("MISSING_PARAM", 400);
  }
  if (Array.isArray(value)) {
    if (!value[0]) {
      throw new AppError("MISSING_PARAM", 400);
    }
    return value[0];
  }
  return value;
}

export async function listWebhooks(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: { code: "UNAUTHENTICATED" } });
    }

    const projectId = getParam(req.params.projectId);
    await assertProjectOwnership(projectId, actor.id);

    const data = await webhookService.list(projectId);
    return res.status(200).json(data);
  } catch (error) {
    next(error);
  }
}

export async function createWebhook(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: { code: "UNAUTHENTICATED" } });
    }

    const projectId = getParam(req.params.projectId);
    await assertProjectOwnership(projectId, actor.id);

    const { url, events } = req.body;
    if (typeof url !== "string" || !Array.isArray(events)) {
      return res.status(400).json({
        error: { code: "VALIDATION_ERROR" },
      });
    }

    const data = await webhookService.create(projectId, {
      url,
      events: events.filter((e): e is string => typeof e === "string"),
    });

    return res.status(201).json(data);
  } catch (error) {
    next(error);
  }
}

export async function deleteWebhook(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: { code: "UNAUTHENTICATED" } });
    }

    const projectId = getParam(req.params.projectId);
    const webhookId = getParam(req.params.webhookId);
    await assertProjectOwnership(projectId, actor.id);

    await webhookService.remove(projectId, webhookId);
    return res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
}

export async function testWebhook(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: { code: "UNAUTHENTICATED" } });
    }

    const projectId = getParam(req.params.projectId);
    const webhookId = getParam(req.params.webhookId);
    await assertProjectOwnership(projectId, actor.id);

    await webhookService.test(projectId, webhookId);
    return res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
}

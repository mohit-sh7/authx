import type { Request, Response, NextFunction } from "express";
import crypto from "node:crypto";
import prisma from "../../config/prisma.js";
import { redis } from "../../config/redis.js";
import { env } from "../../config/env.js";
import { sha256 } from "../../shared/crypto/hash.js";
import { emailService } from "../../services/email.service.js";
import {
  assertOrgOwnership,
  assertProjectOwnership,
} from "../../services/authorization.service.js";

/* =========================
   CREATE ORG
========================= */

export const createOrganization = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const { projectId, name } = req.body;
    if (
      typeof projectId !== "string" ||
      typeof name !== "string" ||
      !name.trim()
    ) {
      return res.status(400).json({
        error: "PROJECT_ID_AND_NAME_REQUIRED",
      });
    }

    await assertProjectOwnership(projectId, actor.id);

    const org = await prisma.organization.create({
      data: {
        projectId,
        name: name.trim(),
      },
    });

    return res.status(201).json({
      id: org.id,
      name: org.name,
      createdAt: org.createdAt,
    });
  } catch (error) {
    next(error);
  }
};

/* =========================
   LIST ORGS
========================= */

export const listOrganizations = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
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

    const orgs = await prisma.organization.findMany({
      where: { projectId, deletedAt: null },
      orderBy: { createdAt: "desc" },
    });

    return res.json({
      organizations: orgs.map((org) => ({
        id: org.id,
        name: org.name,
        createdAt: org.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
};

/* =========================
   GET ORG
========================= */

export const getOrganization = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const orgId = String(req.params.orgId || "");
    const org = await assertOrgOwnership(orgId, actor.id);

    return res.json({
      id: org.id,
      name: org.name,
      slug: org.name.toLowerCase().replace(/\s+/g, "-"),
      role: "owner",
      createdAt: org.createdAt,
    });
  } catch (error) {
    next(error);
  }
};

/* =========================
   GET ORG MEMBERS
========================= */

export const getOrganizationMembers = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const orgId = String(req.params.orgId || "");
    await assertOrgOwnership(orgId, actor.id);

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

    return res.json({
      members: members.map((member) => ({
        id: member.userId,
        email: member.user.authMethods[0]?.identifier || "",
        role: String(member.role).toLowerCase(),
        joinedAt: member.createdAt,
      })),
    });
  } catch (error) {
    next(error);
  }
};

/* =========================
   GET ORG API KEYS
========================= */

export const getOrganizationApiKeys = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const orgId = String(req.params.orgId || "");
    await assertOrgOwnership(orgId, actor.id);

    const keys = await prisma.apiKey.findMany({
      where: {
        orgId,
        revokedAt: null,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        type: true,
        name: true,
        scopes: true,
        prefix: true,
        createdAt: true,
      },
    });

    return res.json({
      keys: keys.map((key) => ({
        id: key.id,
        name: key.name ?? key.type,
        prefix: key.prefix,
        scopes: Array.isArray(key.scopes) ? key.scopes : [],
        createdAt: key.createdAt,
        lastUsedAt: null,
      })),
    });
  } catch (error) {
    next(error);
  }
};

/* =========================
   INVITE MEMBER
========================= */

export const inviteOrganizationMember = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const orgId = String(req.params.orgId || "");
    const { email, role } = req.body;

    if (typeof email !== "string" || typeof role !== "string") {
      return res.status(400).json({ error: "EMAIL_AND_ROLE_REQUIRED" });
    }

    const org = await assertOrgOwnership(orgId, actor.id);
    const normalizedEmail = email.trim().toLowerCase();
    const rawToken = crypto.randomBytes(32).toString("hex");
    const INVITE_TTL_SECONDS = 7 * 24 * 60 * 60;

    await redis.set(
      `org:invite:${sha256(rawToken)}`,
      JSON.stringify({
        orgId,
        projectId: org.projectId,
        email: normalizedEmail,
        role,
      }),
      "EX",
      INVITE_TTL_SECONDS
    );

    const inviteLink = `${env.APP_URL}/invite/${orgId}?token=${encodeURIComponent(
      rawToken
    )}&email=${encodeURIComponent(normalizedEmail)}`;

    await emailService.sendOrganizationInvite(
      normalizedEmail,
      actor.email || "AuthX Admin",
      org.name,
      inviteLink
    );

    return res.json({
      success: true,
      message: "Invitation sent successfully",
    });
  } catch (error) {
    next(error);
  }
};

/* =========================
   REMOVE MEMBER
========================= */

export const removeOrganizationMember = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const actor = req.platformUser;
    if (!actor) {
      return res.status(401).json({ error: "UNAUTHENTICATED" });
    }

    const orgId = String(req.params.orgId || "");
    const memberId = String(req.params.memberId || "");

    if (!orgId || !memberId) {
      return res.status(400).json({ error: "ORG_ID_AND_MEMBER_ID_REQUIRED" });
    }

    await assertOrgOwnership(orgId, actor.id);

    const deleted = await prisma.membership.deleteMany({
      where: {
        organizationId: orgId,
        OR: [{ id: memberId }, { userId: memberId }],
      },
    });

    if (deleted.count === 0) {
      return res.status(404).json({ error: "MEMBER_NOT_FOUND" });
    }

    return res.status(204).send();
  } catch (error) {
    next(error);
  }
};

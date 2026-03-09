// src/modules/organizations/orgs.routes.ts

import { Router } from "express";
import prisma from "../../config/prisma.js";

import {
  createOrganization,
  listOrganizations,
  getOrganization,
} from "./orgs.controller.js";

import { authenticateUser } from "../../middlewares/authenticateUser.js";
import { resolveOrganization } from "../../middlewares/resolveOrganization.js";
import { requireOrgRole } from "../../middlewares/requireOrgRole.js";

const router = Router();

/**
 * Create organization
 */
router.post(
  "/",
  authenticateUser,
  createOrganization
);

/**
 * List organizations for current user
 */
router.get(
  "/",
  authenticateUser,
  listOrganizations
);

/**
 * Get organization by ID
 */
router.get(
  "/:orgId",
  authenticateUser,
  getOrganization
);

/* ======================================================
   👥 ORGANIZATION MEMBERS MANAGEMENT
   ====================================================== */

/**
 * List members (owner/admin only)
 */
router.get(
  "/:orgId/members",
  authenticateUser,
  resolveOrganization,
  requireOrgRole(["owner", "admin"]),
  async (req, res) => {
    const org = req.organization!;

    const memberships = await prisma.membership.findMany({
      where: { organizationId: org.id },
      include: {
        user: true,
      },
    });

    return res.json({
      members: memberships.map((m) => ({
        membershipId: m.id,
        userId: m.userId,
        role: m.role,
        joinedAt: m.createdAt,
      })),
    });
  }
);

/**
 * Remove member (owner only)
 */
import { RequestHandler } from "express";

const removeMember: RequestHandler<{
  orgId: string;
  membershipId: string;
}> = async (req, res, next) => {
  try {
    const { membershipId } = req.params;
    const org = req.organization!;

    const membership = await prisma.membership.findUnique({
      where: { id: membershipId },
    });

    if (!membership || membership.organizationId !== org.id) {
      return res.status(404).json({
        error: "MEMBERSHIP_NOT_FOUND",
      });
    }

    await prisma.membership.delete({
      where: { id: membershipId },
    });

    return res.json({
      status: "MEMBER_REMOVED",
    });
  } catch (err) {
    next(err);
  }
};

export default router;
// src/modules/organizations/orgs.routes.ts

import { Router } from "express";

import {
  createOrganization,
  listOrganizations,
  getOrganization,
  getOrganizationMembers,
  getOrganizationApiKeys,
  inviteOrganizationMember,
  removeOrganizationMember,
} from "./orgs.controller.js";

const router = Router();

router.post("/", createOrganization);
router.get("/", listOrganizations);
router.get("/:orgId", getOrganization);
router.get("/:orgId/members", getOrganizationMembers);
router.delete("/:orgId/members/:memberId", removeOrganizationMember);
router.get("/:orgId/api-keys", getOrganizationApiKeys);
router.post("/:orgId/invite", inviteOrganizationMember);

export default router;

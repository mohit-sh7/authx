// src/modules/webhooks/webhooks.routes.ts

import { Router } from "express";

import {
  listWebhooks,
  createWebhook,
  deleteWebhook,
  testWebhook,
} from "./webhooks.controller.js";

import { authenticatePlatformUser } from "../../middlewares/authenticatePlatformUser.js";

const router = Router();

/* =========================
   All webhook routes require
   platform authentication
========================= */
router.use(
  authenticatePlatformUser
);

/* =========================
   LIST
========================= */
router.get(
  "/:projectId/webhooks",
  listWebhooks
);

/* =========================
   CREATE
========================= */
router.post(
  "/:projectId/webhooks",
  createWebhook
);

/* =========================
   DELETE
========================= */
router.delete(
  "/:projectId/webhooks/:webhookId",
  deleteWebhook
);

/* =========================
   TEST
========================= */
router.post(
  "/:projectId/webhooks/:webhookId/test",
  testWebhook
);

export default router;
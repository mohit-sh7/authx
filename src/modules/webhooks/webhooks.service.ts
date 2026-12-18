// src/modules/webhooks/webhooks.service.ts

import prisma from "../../config/prisma.js";
import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors.js";
import { encryptSecret, decryptSecret } from "../../shared/crypto/index.js";

type WebhookPayload = {
  event: string;
  createdAt: string;
  data: Record<string, unknown>;
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "169.254.169.254",
  "metadata.google.internal",
]);

function isPrivateIpLiteral(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, "");
  if (clean.startsWith("10.") || clean.startsWith("127.") || clean.startsWith("169.254.")) {
    return true;
  }
  if (clean.startsWith("192.168.")) return true;
  const match172 = /^172\.(\d+)\./.exec(clean);
  if (match172 && Number(match172[1]) >= 16 && Number(match172[1]) <= 31) {
    return true;
  }
  if (clean === "::1" || clean.startsWith("fe80:") || clean.startsWith("fc") || clean.startsWith("fd")) {
    return true;
  }
  return false;
}

function validateWebhookUrl(rawUrl: string) {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError("INVALID_WEBHOOK_URL", 400);
  }

  const allowedProtocols =
    env.NODE_ENV === "production" ? ["https:"] : ["http:", "https:"];

  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new AppError("INVALID_WEBHOOK_URL", 400);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "169.254.169.254" ||
    hostname === "metadata.google.internal" ||
    (env.NODE_ENV === "production" &&
      (BLOCKED_HOSTNAMES.has(hostname) || isPrivateIpLiteral(hostname)))
  ) {
    throw new AppError("INVALID_WEBHOOK_URL", 400);
  }
}

async function deliverWebhook(
  webhook: {
    id: string;
    url: string;
    secret: string;
  },
  payload: WebhookPayload
) {
  const timestamp = Date.now().toString();
  const body = JSON.stringify(payload);
  const rawSecret = decryptSecret(webhook.secret);

  const signature = crypto
    .createHmac("sha256", rawSecret)
    .update(`${timestamp}.${body}`)
    .digest("hex");

  const res = await fetch(webhook.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-authx-event": payload.event,
      "x-authx-timestamp": timestamp,
      "x-authx-signature": signature,
    },
    body,
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    throw new Error(`WEBHOOK_HTTP_${res.status}`);
  }
}

async function deliverWebhookWithRetry(
  webhook: {
    id: string;
    url: string;
    secret: string;
  },
  payload: WebhookPayload,
  maxAttempts = 3
) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await deliverWebhook(webhook, payload);
      return;
    } catch (err) {
      if (attempt === maxAttempts) {
        console.error(
          `Webhook delivery failed after ${maxAttempts} attempts (${webhook.id}):`,
          err instanceof Error ? err.message : err
        );
        return;
      }
      await new Promise((r) => setTimeout(r, 250 * 2 ** (attempt - 1)));
    }
  }
}

export const webhookService = {
  async list(projectId: string) {
    return prisma.webhookEndpoint.findMany({
      where: {
        projectId,
        deletedAt: null,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        projectId: true,
        url: true,
        events: true,
        isActive: true,
        createdAt: true,
      },
    });
  },

  async create(
    projectId: string,
    data: {
      url: string;
      events: string[];
    }
  ) {
    validateWebhookUrl(data.url);

    const rawSecret = "whsec_" + crypto.randomBytes(24).toString("hex");
    const encryptedSecret = encryptSecret(rawSecret);

    const created = await prisma.webhookEndpoint.create({
      data: {
        projectId,
        url: data.url,
        secret: encryptedSecret,
        events: data.events,
      },
    });

    return {
      id: created.id,
      projectId: created.projectId,
      url: created.url,
      events: created.events,
      isActive: created.isActive,
      createdAt: created.createdAt,
      secret: rawSecret,
    };
  },

  async remove(projectId: string, webhookId: string) {
    const existing = await prisma.webhookEndpoint.findFirst({
      where: {
        id: webhookId,
        projectId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new AppError("WEBHOOK_NOT_FOUND", 404);
    }

    await prisma.webhookEndpoint.update({
      where: { id: webhookId },
      data: {
        deletedAt: new Date(),
        isActive: false,
      },
    });

    return { success: true };
  },

  async emitEvent(
    projectId: string,
    event: string,
    data: Record<string, unknown>
  ) {
    const webhooks = await prisma.webhookEndpoint.findMany({
      where: {
        projectId,
        deletedAt: null,
        isActive: true,
      },
    });

    const payload: WebhookPayload = {
      event,
      createdAt: new Date().toISOString(),
      data,
    };

    for (const webhook of webhooks) {
      const subscribed =
        Array.isArray(webhook.events) &&
        (webhook.events as string[]).includes(event);

      if (!subscribed) {
        continue;
      }

      void deliverWebhookWithRetry(webhook, payload);
    }
  },

  async test(projectId: string, webhookId: string) {
    const webhook = await prisma.webhookEndpoint.findFirst({
      where: {
        id: webhookId,
        projectId,
        deletedAt: null,
        isActive: true,
      },
    });

    if (!webhook) {
      throw new AppError("WEBHOOK_NOT_FOUND", 404);
    }

    await deliverWebhook(webhook, {
      event: "test.event",
      createdAt: new Date().toISOString(),
      data: { projectId },
    });

    return { success: true };
  },
};

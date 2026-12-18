// src/modules/auth/tenant-oauth.routes.ts

import { Router, type Request, type Response } from "express";
import { env } from "../../config/env.js";
import { rateLimit } from "../../middlewares/rateLimit.js";
import {
  createTenantOAuthUrl,
  handleTenantOAuthCallback,
  type TenantOAuthProvider,
} from "./tenant-oauth.service.js";

const router = Router();

const oauthRateLimit = rateLimit({
  keyPrefix: "tenant-oauth",
  limit: 20,
  windowSeconds: 60,
  allowAnonymous: true,
});

function parseProvider(raw: string | undefined): TenantOAuthProvider | null {
  if (raw === "google" || raw === "github") return raw;
  return null;
}

router.get("/:provider", oauthRateLimit, async (req: Request, res: Response) => {
  const provider = parseProvider(String(req.params.provider || ""));
  if (!provider) {
    return res.status(400).json({ error: "INVALID_OAUTH_PROVIDER" });
  }

  const projectId =
    typeof req.query.projectId === "string" ? req.query.projectId : "";
  if (!projectId) {
    return res.status(400).json({ error: "PROJECT_ID_REQUIRED" });
  }

  const redirectUri =
    typeof req.query.redirectUri === "string" ? req.query.redirectUri : undefined;
  const requestOrigin = `${req.protocol}://${req.get("host")}`;

  const url = await createTenantOAuthUrl({
    provider,
    projectId,
    ...(redirectUri ? { redirectUri } : {}),
    requestOrigin,
  });

  return res.redirect(url);
});

router.get(
  "/:provider/callback",
  oauthRateLimit,
  async (req: Request, res: Response) => {
    const provider = parseProvider(String(req.params.provider || ""));
    if (!provider) {
      return res.status(400).json({ error: "INVALID_OAUTH_PROVIDER" });
    }

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";

    if (!code || !state) {
      return res.status(400).json({ error: "OAUTH_CODE_AND_STATE_REQUIRED" });
    }

    const ua = req.headers["user-agent"];
    const result = await handleTenantOAuthCallback({
      provider,
      code,
      state,
      device: {
        ip: req.ip ?? "0.0.0.0",
        ...(typeof ua === "string" ? { userAgent: ua } : {}),
      },
    });

    res.cookie("refresh_token", result.refreshToken, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: "lax",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    if (req.headers.accept?.includes("application/json")) {
      return res.status(200).json({
        status: "SESSION_ISSUED",
        accessToken: result.accessToken,
        expiresIn: 900,
        mfaRequired: result.mfaRequired,
      });
    }

    const target = new URL(result.redirectUri);
    target.searchParams.set("accessToken", result.accessToken);
    return res.redirect(target.toString());
  }
);

export default router;

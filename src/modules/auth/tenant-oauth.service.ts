// src/modules/auth/tenant-oauth.service.ts

import crypto from "node:crypto";
import prisma from "../../config/prisma.js";
import { redis } from "../../config/redis.js";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors.js";
import { decryptSecret } from "../../shared/crypto/encryption.js";
import { resolveAuthConfig } from "../projects/projects.config.js";
import { sessionService } from "../../services/session.service.js";
import { tokenService } from "../../services/token.service.js";
import { auditService } from "../../services/audit.service.js";
import { webhookService } from "../webhooks/webhooks.service.js";
import { mfaService } from "../mfa/mfa.service.js";
import { resolveUserTenantClaims } from "../../services/sentinelAuth.service.js";

export type TenantOAuthProvider = "google" | "github";

const OAUTH_STATE_TTL_SECONDS = 600;
const SESSION_TTL_DAYS = 30;
const REFRESH_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60;

function getCallbackUrl(provider: TenantOAuthProvider, requestOrigin?: string) {
  const base = requestOrigin || `http://localhost:${env.PORT}`;
  return `${base}/v1/auth/oauth/${provider}/callback`;
}

function isAllowedRedirect(redirectUri: string, allowedOriginsRaw: unknown): boolean {
  try {
    const parsed = new URL(redirectUri);
    const origins = Array.isArray(allowedOriginsRaw)
      ? allowedOriginsRaw.filter((o): o is string => typeof o === "string")
      : [];
    if (origins.length === 0) {
      return parsed.origin === env.APP_URL;
    }
    return origins.includes(parsed.origin) || parsed.origin === env.APP_URL;
  } catch {
    return false;
  }
}

export async function createTenantOAuthUrl(params: {
  provider: TenantOAuthProvider;
  projectId: string;
  redirectUri?: string;
  requestOrigin?: string;
}): Promise<string> {
  const project = await prisma.project.findFirst({
    where: { id: params.projectId, deletedAt: null },
  });

  if (!project) {
    throw new AppError("PROJECT_NOT_FOUND", 404);
  }

  const cfg = resolveAuthConfig(project.authConfig);
  const providerCfg = cfg.providers[params.provider];

  if (!providerCfg.enabled) {
    throw new AppError("PROVIDER_DISABLED", 403);
  }
  if (!providerCfg.clientId || !providerCfg.clientSecretEnc) {
    throw new AppError("OAUTH_NOT_CONFIGURED", 400);
  }

  const fallbackRedirect = `${env.APP_URL}/u/${project.id}/login`;
  const redirectUri = params.redirectUri || fallbackRedirect;
  if (!isAllowedRedirect(redirectUri, project.allowedOrigins)) {
    throw new AppError("INVALID_REDIRECT_URI", 400);
  }

  const state = crypto.randomBytes(24).toString("hex");
  const callbackUrl = getCallbackUrl(params.provider, params.requestOrigin);

  await redis.set(
    `tenant:oauth:state:${state}`,
    JSON.stringify({
      projectId: project.id,
      provider: params.provider,
      redirectUri,
      callbackUrl,
    }),
    "EX",
    OAUTH_STATE_TTL_SECONDS
  );

  if (params.provider === "google") {
    const query = new URLSearchParams({
      client_id: providerCfg.clientId,
      redirect_uri: callbackUrl,
      response_type: "code",
      scope: "openid email profile",
      state,
      access_type: "offline",
      prompt: "consent",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${query.toString()}`;
  }

  const query = new URLSearchParams({
    client_id: providerCfg.clientId,
    redirect_uri: callbackUrl,
    scope: "read:user user:email",
    state,
  });
  return `https://github.com/login/oauth/authorize?${query.toString()}`;
}

async function fetchGoogleProfile(
  code: string,
  clientId: string,
  clientSecret: string,
  redirectUri: string
) {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) throw new AppError("OAUTH_EXCHANGE_FAILED", 401);
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) throw new AppError("OAUTH_EXCHANGE_FAILED", 401);

  const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userRes.ok) throw new AppError("OAUTH_PROFILE_FAILED", 401);

  const profile = (await userRes.json()) as { id?: string; email?: string };
  if (!profile.id || !profile.email) throw new AppError("OAUTH_EMAIL_REQUIRED", 400);

  return {
    providerUserId: profile.id,
    email: profile.email.toLowerCase(),
  };
}

async function fetchGithubProfile(
  code: string,
  clientId: string,
  clientSecret: string,
  redirectUri: string
) {
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) throw new AppError("OAUTH_EXCHANGE_FAILED", 401);
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) throw new AppError("OAUTH_EXCHANGE_FAILED", 401);

  const headers = {
    Authorization: `Bearer ${tokenData.access_token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "AuthX-Backend",
  };

  const userRes = await fetch("https://api.github.com/user", { headers });
  if (!userRes.ok) throw new AppError("OAUTH_PROFILE_FAILED", 401);
  const profile = (await userRes.json()) as { id?: number; email?: string | null };

  let email = profile.email ?? undefined;
  if (!email) {
    const emailsRes = await fetch("https://api.github.com/user/emails", { headers });
    if (emailsRes.ok) {
      const emails = (await emailsRes.json()) as Array<{
        email: string;
        primary: boolean;
        verified: boolean;
      }>;
      const primary = emails.find((e) => e.primary && e.verified) ?? emails[0];
      email = primary?.email;
    }
  }

  if (!profile.id || !email) throw new AppError("OAUTH_EMAIL_REQUIRED", 400);

  return {
    providerUserId: String(profile.id),
    email: email.toLowerCase(),
  };
}

export async function handleTenantOAuthCallback(params: {
  provider: TenantOAuthProvider;
  code: string;
  state: string;
  device: { ip: string; userAgent?: string };
}) {
  const stateKey = `tenant:oauth:state:${params.state}`;
  const rawState = await redis.get(stateKey);
  if (!rawState) {
    throw new AppError("INVALID_OAUTH_STATE", 400);
  }
  await redis.del(stateKey);

  const statePayload = JSON.parse(rawState) as {
    projectId: string;
    provider: TenantOAuthProvider;
    redirectUri: string;
    callbackUrl: string;
  };

  if (statePayload.provider !== params.provider) {
    throw new AppError("INVALID_OAUTH_STATE", 400);
  }

  const project = await prisma.project.findFirst({
    where: { id: statePayload.projectId, deletedAt: null },
  });
  if (!project) {
    throw new AppError("PROJECT_NOT_FOUND", 404);
  }

  const cfg = resolveAuthConfig(project.authConfig);
  const providerCfg = cfg.providers[params.provider];
  if (!providerCfg.enabled || !providerCfg.clientId || !providerCfg.clientSecretEnc) {
    throw new AppError("PROVIDER_DISABLED", 403);
  }

  const clientSecret = decryptSecret(providerCfg.clientSecretEnc);
  const profile =
    params.provider === "google"
      ? await fetchGoogleProfile(
          params.code,
          providerCfg.clientId,
          clientSecret,
          statePayload.callbackUrl
        )
      : await fetchGithubProfile(
          params.code,
          providerCfg.clientId,
          clientSecret,
          statePayload.callbackUrl
        );

  const authType = `OAUTH_${params.provider.toUpperCase()}`;

  let authMethod = await prisma.authMethod.findFirst({
    where: {
      projectId: project.id,
      identifier: profile.email,
      deletedAt: null,
    },
    include: { user: true },
  });

  let userId: string;
  if (authMethod) {
    if (authMethod.user.deletedAt !== null) {
      throw new AppError("USER_DELETED", 404);
    }
    userId = authMethod.userId;
  } else {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { projectId: project.id },
      });
      await tx.authMethod.create({
        data: {
          userId: user.id,
          projectId: project.id,
          type: authType,
          identifier: profile.email,
          secretHash: profile.providerUserId,
        },
      });
      return user;
    });
    userId = created.id;

    await webhookService.emitEvent(project.id, "user.created", {
      userId,
      email: profile.email,
      provider: params.provider,
    });
  }

  const session = await sessionService.create({
    userId,
    projectId: project.id,
    ipAddress: params.device.ip,
    ...(params.device.userAgent ? { userAgent: params.device.userAgent } : {}),
    ttlDays: SESSION_TTL_DAYS,
  });

  const refreshToken = tokenService.createRefreshToken(session.id);
  await sessionService.storeRefreshToken(
    session.id,
    refreshToken,
    REFRESH_TTL_SECONDS
  );

  await auditService.log({
    projectId: project.id,
    userId,
    event: "USER_LOGIN",
    metadata: { sessionId: session.id, provider: params.provider },
  });

  await webhookService.emitEvent(project.id, "session.created", {
    sessionId: session.id,
    userId,
    ip: params.device.ip,
    userAgent: params.device.userAgent ?? null,
  });

  const mfaRequired = await mfaService.isMfaRequired(userId);
  const tenantClaims = await resolveUserTenantClaims(userId, project.id);

  const accessToken = tokenService.createAccessToken({
    sub: userId,
    sessionId: session.id,
    projectId: project.id,
    ...tenantClaims,
    mfaVerified: false,
  });

  return {
    redirectUri: statePayload.redirectUri,
    accessToken,
    refreshToken,
    mfaRequired,
  };
}

// src/modules/platform-auth/platform-oauth.service.ts

import crypto from "node:crypto";
import prisma from "../../config/prisma.js";
import { redis } from "../../config/redis.js";
import { env } from "../../config/env.js";
import { AppError } from "../../shared/errors.js";
import { passwordService } from "../../services/password.service.js";
import {
  createPlatformAccessToken,
  createPlatformRefreshToken,
} from "./platform-auth.service.js";

export type OAuthProvider = "google" | "github";

const OAUTH_STATE_TTL_SECONDS = 600;

function getProviderConfig(provider: OAuthProvider) {
  if (provider === "google") {
    return {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri:
        env.GOOGLE_REDIRECT_URI ||
        `http://localhost:${env.PORT}/v1/platform/auth/google/callback`,
    };
  }
  return {
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    redirectUri:
      env.GITHUB_REDIRECT_URI ||
      `http://localhost:${env.PORT}/v1/platform/auth/github/callback`,
  };
}

export async function createOAuthAuthorizationUrl(
  provider: OAuthProvider
): Promise<string> {
  const cfg = getProviderConfig(provider);
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new AppError("OAUTH_NOT_CONFIGURED", 501);
  }

  const state = crypto.randomBytes(24).toString("hex");
  await redis.set(
    `platform:oauth:state:${state}`,
    provider,
    "EX",
    OAUTH_STATE_TTL_SECONDS
  );

  if (provider === "google") {
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      access_type: "offline",
      prompt: "consent",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    scope: "read:user user:email",
    state,
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

async function exchangeGoogleCode(code: string, cfg: ReturnType<typeof getProviderConfig>) {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    throw new AppError("OAUTH_EXCHANGE_FAILED", 401);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new AppError("OAUTH_EXCHANGE_FAILED", 401);
  }

  const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userRes.ok) {
    throw new AppError("OAUTH_PROFILE_FAILED", 401);
  }

  const profile = (await userRes.json()) as {
    id?: string;
    email?: string;
    name?: string;
  };

  if (!profile.id || !profile.email) {
    throw new AppError("OAUTH_EMAIL_REQUIRED", 400);
  }

  return {
    providerUserId: profile.id,
    email: profile.email.toLowerCase(),
    name: profile.name || profile.email.split("@")[0] || "User",
  };
}

async function exchangeGithubCode(code: string, cfg: ReturnType<typeof getProviderConfig>) {
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code,
      redirect_uri: cfg.redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    throw new AppError("OAUTH_EXCHANGE_FAILED", 401);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new AppError("OAUTH_EXCHANGE_FAILED", 401);
  }

  const headers = {
    Authorization: `Bearer ${tokenData.access_token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "AuthX-Backend",
  };

  const userRes = await fetch("https://api.github.com/user", { headers });
  if (!userRes.ok) {
    throw new AppError("OAUTH_PROFILE_FAILED", 401);
  }

  const profile = (await userRes.json()) as {
    id?: number;
    email?: string | null;
    name?: string | null;
    login?: string;
  };

  let email = profile.email ?? undefined;
  if (!email) {
    const emailsRes = await fetch("https://api.github.com/user/emails", {
      headers,
    });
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

  if (!profile.id || !email) {
    throw new AppError("OAUTH_EMAIL_REQUIRED", 400);
  }

  return {
    providerUserId: String(profile.id),
    email: email.toLowerCase(),
    name: profile.name || profile.login || "User",
  };
}

export async function handleOAuthCallback(
  provider: OAuthProvider,
  code: string,
  state: string
) {
  const stateKey = `platform:oauth:state:${state}`;
  const storedProvider = await redis.get(stateKey);
  if (!storedProvider || storedProvider !== provider) {
    throw new AppError("INVALID_OAUTH_STATE", 400);
  }
  await redis.del(stateKey);

  const cfg = getProviderConfig(provider);
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new AppError("OAUTH_NOT_CONFIGURED", 501);
  }

  const profile =
    provider === "google"
      ? await exchangeGoogleCode(code, cfg)
      : await exchangeGithubCode(code, cfg);

  const existingOAuth = await prisma.platformOAuthAccount.findUnique({
    where: {
      provider_providerUserId: {
        provider,
        providerUserId: profile.providerUserId,
      },
    },
    include: { platformUser: true },
  });

  let user = existingOAuth?.platformUser;

  if (!user) {
    user =
      (await prisma.platformUser.findUnique({
        where: { email: profile.email },
      })) ?? undefined;

    if (!user) {
      const randomPasswordHash = await passwordService.hash(
        crypto.randomBytes(32).toString("hex")
      );
      user = await prisma.platformUser.create({
        data: {
          email: profile.email,
          name: profile.name,
          passwordHash: randomPasswordHash,
        },
      });
    }

    await prisma.platformOAuthAccount.create({
      data: {
        platformUserId: user.id,
        provider,
        providerUserId: profile.providerUserId,
      },
    });
  }

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
    accessToken: createPlatformAccessToken(user.id),
    refreshToken: createPlatformRefreshToken(user.id),
  };
}

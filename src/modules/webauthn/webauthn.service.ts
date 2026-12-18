// src/modules/webauthn/webauthn.service.ts

import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";

import prisma from "../../config/prisma.js";
import { redis } from "../../config/redis.js";
import type { WebAuthnErrorCode } from "./webauthn.types.js";

const CHALLENGE_TTL_SECONDS = 300;
const SESSION_TTL_DAYS = 30;
const encoder = new TextEncoder();

function getAllowedOrigins(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((o): o is string => typeof o === "string");
}

export class WebAuthnService {
  async generateRegisterOptions(projectId: string, userId: string) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, deletedAt: null },
    });

    if (!project) {
      throw this.error("PROJECT_CONTEXT_REQUIRED");
    }

    const allowedOrigins = getAllowedOrigins(project.allowedOrigins);
    const firstOrigin = allowedOrigins[0];
    if (!firstOrigin) {
      throw this.error("PROJECT_CONTEXT_REQUIRED");
    }

    const rpID = new URL(firstOrigin).hostname;

    const options = await generateRegistrationOptions({
      rpName: "AuthX",
      rpID,
      userID: encoder.encode(userId),
      userName: userId,
      attestationType: "none",
    });

    await redis.set(
      `webauthn:register:${projectId}:${userId}`,
      options.challenge,
      "EX",
      CHALLENGE_TTL_SECONDS
    );

    return options;
  }

  async verifyRegister(
    projectId: string,
    userId: string,
    credential: unknown,
    origin: string | undefined
  ): Promise<void> {
    const project = await prisma.project.findFirst({
      where: { id: projectId, deletedAt: null },
    });

    if (!project) {
      throw this.error("PROJECT_CONTEXT_REQUIRED");
    }

    const allowedOrigins = getAllowedOrigins(project.allowedOrigins);
    if (!origin || !allowedOrigins.includes(origin)) {
      throw this.error("VERIFICATION_FAILED");
    }

    const challengeKey = `webauthn:register:${projectId}:${userId}`;
    const expectedChallenge = await redis.get(challengeKey);

    if (!expectedChallenge) {
      throw this.error("CHALLENGE_NOT_FOUND");
    }

    const rpID = new URL(origin).hostname;

    const verification = await verifyRegistrationResponse({
      response: credential as never,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    });

    if (!verification.verified || !verification.registrationInfo) {
      throw this.error("VERIFICATION_FAILED");
    }

    const cred = verification.registrationInfo.credential;

    const existing = await prisma.authMethod.findFirst({
      where: {
        projectId,
        type: "WEBAUTHN",
        identifier: cred.id,
        deletedAt: null,
      },
    });

    if (existing) {
      throw this.error("CREDENTIAL_ALREADY_EXISTS");
    }

    await prisma.authMethod.create({
      data: {
        userId,
        projectId,
        type: "WEBAUTHN",
        identifier: cred.id,
        secretHash: JSON.stringify({
          publicKey: Buffer.from(cred.publicKey).toString("base64"),
          counter: cred.counter,
        }),
      },
    });

    await redis.del(challengeKey);
  }

  async generateLoginOptions(projectId: string, identifier: string) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, deletedAt: null },
    });

    if (!project) {
      throw this.error("PROJECT_CONTEXT_REQUIRED");
    }

    const allowedOrigins = getAllowedOrigins(project.allowedOrigins);
    const firstOrigin = allowedOrigins[0];
    if (!firstOrigin) {
      throw this.error("PROJECT_CONTEXT_REQUIRED");
    }

    const rpID = new URL(firstOrigin).hostname;

    const identifierMethod = await prisma.authMethod.findFirst({
      where: {
        projectId,
        identifier: identifier.trim().toLowerCase(),
        deletedAt: null,
        user: { deletedAt: null },
      },
    });

    if (!identifierMethod) {
      throw this.error("CREDENTIAL_NOT_FOUND");
    }

    const userId = identifierMethod.userId;

    const authMethods = await prisma.authMethod.findMany({
      where: {
        projectId,
        userId,
        type: "WEBAUTHN",
        deletedAt: null,
      },
    });

    if (authMethods.length === 0) {
      throw this.error("CREDENTIAL_NOT_FOUND");
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: authMethods
        .filter((m): m is typeof m & { identifier: string } => m.identifier !== null)
        .map((m) => ({ id: m.identifier })),
    });

    await redis.set(
      `webauthn:login:${projectId}:${userId}`,
      options.challenge,
      "EX",
      CHALLENGE_TTL_SECONDS
    );

    return { options, userId };
  }

  async verifyLogin(
    projectId: string,
    credential: unknown,
    origin: string | undefined,
    ipAddress?: string,
    userAgent?: string
  ): Promise<{ userId: string; sessionId: string }> {
    const project = await prisma.project.findFirst({
      where: { id: projectId, deletedAt: null },
    });

    if (!project) {
      throw this.error("PROJECT_CONTEXT_REQUIRED");
    }

    const allowedOrigins = getAllowedOrigins(project.allowedOrigins);
    if (!origin || !allowedOrigins.includes(origin)) {
      throw this.error("VERIFICATION_FAILED");
    }

    const cred = credential as { id?: unknown };
    if (!cred || typeof cred.id !== "string") {
      throw this.error("CREDENTIAL_REQUIRED");
    }

    const authMethod = await prisma.authMethod.findFirst({
      where: {
        projectId,
        type: "WEBAUTHN",
        identifier: cred.id,
        deletedAt: null,
        user: { deletedAt: null },
      },
    });

    if (!authMethod || !authMethod.secretHash) {
      throw this.error("CREDENTIAL_NOT_FOUND");
    }

    const challengeKey = `webauthn:login:${projectId}:${authMethod.userId}`;
    const expectedChallenge = await redis.get(challengeKey);

    if (!expectedChallenge) {
      throw this.error("CHALLENGE_NOT_FOUND");
    }

    const stored = JSON.parse(authMethod.secretHash) as {
      publicKey: string;
      counter: number;
    };

    const rpID = new URL(origin).hostname;

    const verification = await verifyAuthenticationResponse({
      response: credential as never,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: cred.id,
        publicKey: Buffer.from(stored.publicKey, "base64"),
        counter: stored.counter,
      },
    });

    if (!verification.verified) {
      throw this.error("VERIFICATION_FAILED");
    }

    // Per WebAuthn spec, authenticators without signature counters report 0 on every assertion.
    const newCounter = verification.authenticationInfo.newCounter;
    if (stored.counter > 0 && newCounter <= stored.counter) {
      throw this.error("VERIFICATION_FAILED");
    }

    const [, session] = await prisma.$transaction([
      prisma.authMethod.update({
        where: { id: authMethod.id },
        data: {
          secretHash: JSON.stringify({
            ...stored,
            counter: newCounter,
          }),
        },
      }),
      prisma.session.create({
        data: {
          userId: authMethod.userId,
          projectId,
          status: "ACTIVE",
          expiresAt: new Date(
            Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
          ),
          ...(ipAddress ? { ipAddress } : {}),
          ...(userAgent ? { userAgent } : {}),
        },
      }),
    ]);

    await redis.del(challengeKey);

    return {
      userId: authMethod.userId,
      sessionId: session.id,
    };
  }

  private error(code: WebAuthnErrorCode): Error & { code: WebAuthnErrorCode } {
    const err = new Error(code) as Error & { code: WebAuthnErrorCode };
    err.code = code;
    return err;
  }
}

import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";

import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { redis } from "../../config/redis.js";
import {
  createPlatformAccessToken,
  createPlatformRefreshToken,
} from "./platform-auth.service.js";

const CHALLENGE_TTL_SECONDS = 300;

export const platformPasskeyService = {
  async registerOptions(userId: string, email: string) {
    const existing = await prisma.platformPasskey.findMany({
      where: { platformUserId: userId },
    });

    const options = await generateRegistrationOptions({
      rpID: env.WEBAUTHN_RP_ID,
      rpName: env.WEBAUTHN_RP_NAME,
      userName: email,
      userID: new TextEncoder().encode(userId),
      attestationType: "none",
      excludeCredentials: existing.map((p) => ({
        id: p.credentialId,
      })),
    });

    await redis.set(
      `platform:passkey:register:${userId}`,
      options.challenge,
      "EX",
      CHALLENGE_TTL_SECONDS
    );

    return options;
  },

  async registerVerify(userId: string, credential: any) {
    const key = `platform:passkey:register:${userId}`;
    const expectedChallenge = await redis.get(key);

    if (!expectedChallenge) {
      throw new Error("CHALLENGE_NOT_FOUND");
    }

    const verification = await verifyRegistrationResponse({
      response: credential,
      expectedChallenge,
      expectedOrigin: env.WEBAUTHN_ORIGIN,
      expectedRPID: env.WEBAUTHN_RP_ID,
    });

    if (!verification.verified || !verification.registrationInfo) {
      throw new Error("PASSKEY_REGISTER_FAILED");
    }

    const cred = verification.registrationInfo.credential;

    await prisma.platformPasskey.create({
      data: {
        platformUserId: userId,
        credentialId: cred.id,
        publicKey: Buffer.from(cred.publicKey).toString("base64"),
        counter: cred.counter,
      },
    });

    await redis.del(key);
  },

  async loginOptions(email: string) {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await prisma.platformUser.findUnique({
      where: { email: normalizedEmail },
      include: { passkeys: true },
    });

    if (!user || user.passkeys.length === 0) {
      throw new Error("PASSKEY_NOT_FOUND");
    }

    const options = await generateAuthenticationOptions({
      rpID: env.WEBAUTHN_RP_ID,
      allowCredentials: user.passkeys.map((p) => ({
        id: p.credentialId,
      })),
    });

    await redis.set(
      `platform:passkey:login:${user.id}`,
      options.challenge,
      "EX",
      CHALLENGE_TTL_SECONDS
    );

    return {
      options,
      userId: user.id,
    };
  },

  async loginVerify(userId: string, credential: any) {
    if (!credential?.id) {
      throw new Error("CREDENTIAL_REQUIRED");
    }

    const passkey = await prisma.platformPasskey.findUnique({
      where: { credentialId: credential.id },
    });

    if (!passkey || passkey.platformUserId !== userId) {
      throw new Error("PASSKEY_NOT_FOUND");
    }

    const key = `platform:passkey:login:${userId}`;
    const expectedChallenge = await redis.get(key);

    if (!expectedChallenge) {
      throw new Error("CHALLENGE_NOT_FOUND");
    }

    const verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge,
      expectedOrigin: env.WEBAUTHN_ORIGIN,
      expectedRPID: env.WEBAUTHN_RP_ID,
      credential: {
        id: passkey.credentialId,
        publicKey: Buffer.from(passkey.publicKey, "base64"),
        counter: passkey.counter,
      },
    });

    if (!verification.verified) {
      throw new Error("LOGIN_FAILED");
    }

    const newCounter = verification.authenticationInfo.newCounter;
    if (passkey.counter > 0 && newCounter <= passkey.counter) {
      throw new Error("LOGIN_FAILED");
    }

    await prisma.platformPasskey.update({
      where: { id: passkey.id },
      data: { counter: newCounter },
    });

    const user = await prisma.platformUser.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
      },
    });

    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }

    await redis.del(key);

    return {
      user,
      accessToken: createPlatformAccessToken(userId),
      refreshToken: createPlatformRefreshToken(userId),
    };
  },
};

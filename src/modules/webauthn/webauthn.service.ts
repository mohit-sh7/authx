import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server'

import  prisma from '../../config/prisma.js'
import  {redis } from '../../config/redis.js'
import { SessionStatus } from '@prisma/client'
import type { WebAuthnErrorCode } from './webauthn.types.js'

const CHALLENGE_TTL_SECONDS = 300
const encoder = new TextEncoder()

export class WebAuthnService {
  /* ================= REGISTER OPTIONS ================= */

  async generateRegisterOptions(projectId: string, userId: string) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
    })

    if (!project) {
      throw this.error('PROJECT_CONTEXT_REQUIRED')
    }

    const firstOrigin = project.allowedOrigins[0]
    if (!firstOrigin) {
      throw this.error('PROJECT_CONTEXT_REQUIRED')
    }

    const rpID = new URL(firstOrigin).hostname

    const options = await generateRegistrationOptions({
      rpName: 'AuthX',
      rpID,
      userID: encoder.encode(userId),
      userName: userId,
      attestationType: 'none',
    })

    await redis.set(
      `webauthn:register:${projectId}:${userId}`,
      options.challenge,
      'EX',
      CHALLENGE_TTL_SECONDS,
    )

    return options
  }

  /* ================= REGISTER VERIFY ================= */

  async verifyRegister(
    projectId: string,
    userId: string,
    credential: unknown,
    origin: string,
  ): Promise<void> {
    const challengeKey = `webauthn:register:${projectId}:${userId}`
    const expectedChallenge = await redis.get(challengeKey)

    if (!expectedChallenge) {
      throw this.error('CHALLENGE_NOT_FOUND')
    }

    const rpID = new URL(origin).hostname

    const verification = await verifyRegistrationResponse({
      response: credential as never,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    })

    if (!verification.verified || !verification.registrationInfo) {
      throw this.error('VERIFICATION_FAILED')
    }

    const cred = verification.registrationInfo.credential

    const existing = await prisma.authMethod.findFirst({
      where: {
        projectId,
        type: 'WEBAUTHN',
        identifier: cred.id,
        deletedAt: null,
      },
    })

    if (existing) {
      throw this.error('CREDENTIAL_ALREADY_EXISTS')
    }

    await prisma.authMethod.create({
      data: {
        userId,
        projectId,
        type: 'WEBAUTHN',
        identifier: cred.id,
        secretHash: JSON.stringify({
          publicKey: Buffer.from(cred.publicKey).toString('base64'),
          counter: cred.counter,
        }),
      },
    })

    await redis.del(challengeKey)
  }

  /* ================= LOGIN OPTIONS ================= */

  async generateLoginOptions(projectId: string, identifier: string) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
    })

    if (!project) {
      throw this.error('PROJECT_CONTEXT_REQUIRED')
    }

    const firstOrigin = project.allowedOrigins[0]
    if (!firstOrigin) {
      throw this.error('PROJECT_CONTEXT_REQUIRED')
    }

    const rpID = new URL(firstOrigin).hostname

    const authMethod = await prisma.authMethod.findFirst({
      where: {
        projectId,
        type: 'WEBAUTHN',
        identifier,
        deletedAt: null,
      },
    })

    if (!authMethod) {
      throw this.error('CREDENTIAL_NOT_FOUND')
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: [
        {
          id: identifier,
        },
      ],
    })

    await redis.set(
      `webauthn:login:${projectId}:${identifier}`,
      options.challenge,
      'EX',
      CHALLENGE_TTL_SECONDS,
    )

    return options
  }

  /* ================= LOGIN VERIFY ================= */

  async verifyLogin(
    projectId: string,
    credential: unknown,
    origin: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ userId: string; sessionId: string }> {
    const cred = credential as { id: string }

    const challengeKey = `webauthn:login:${projectId}:${cred.id}`
    const expectedChallenge = await redis.get(challengeKey)

    if (!expectedChallenge) {
      throw this.error('CHALLENGE_NOT_FOUND')
    }

    const authMethod = await prisma.authMethod.findFirst({
      where: {
        projectId,
        type: 'WEBAUTHN',
        identifier: cred.id,
        deletedAt: null,
      },
    })

    if (!authMethod || !authMethod.secretHash) {
      throw this.error('CREDENTIAL_NOT_FOUND')
    }

    const stored = JSON.parse(authMethod.secretHash) as {
      publicKey: string
      counter: number
    }

    const rpID = new URL(origin).hostname

    const verification = await verifyAuthenticationResponse({
      response: credential as never,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: cred.id,
        publicKey: Buffer.from(stored.publicKey, 'base64'),
        counter: stored.counter,
      },
    })

    if (!verification.verified) {
      throw this.error('VERIFICATION_FAILED')
    }

    const [, session] = await prisma.$transaction([
      prisma.authMethod.update({
        where: { id: authMethod.id },
        data: {
          secretHash: JSON.stringify({
            ...stored,
            counter: verification.authenticationInfo.newCounter,
          }),
        },
      }),
      prisma.session.create({
        data: {
          userId: authMethod.userId,
          projectId,
          status: SessionStatus.ACTIVE,
          expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
          ...(ipAddress ? { ipAddress } : {}),
          ...(userAgent ? { userAgent } : {}),
        },
      }),
    ])

    await redis.del(challengeKey)

    return {
      userId: authMethod.userId,
      sessionId: session.id,
    }
  }

  private error(code: WebAuthnErrorCode): Error & { code: WebAuthnErrorCode } {
    const err = new Error(code) as Error & { code: WebAuthnErrorCode }
    err.code = code
    return err
  }
}
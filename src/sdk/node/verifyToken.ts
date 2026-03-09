import jwt from 'jsonwebtoken'
import type { VerifyTokenResult } from '../shared/types.js'

export function verifyToken(
  token: string,
  secret: string
): VerifyTokenResult {
  try {
    const payload = jwt.verify(token, secret) as {
      sub: string
      sessionId: string
      projectId: string
      mfaVerified?: boolean
    }

    return {
      valid: true,
      payload,
    }
  } catch (err) {
    return {
      valid: false,
      error: 'INVALID_TOKEN',
    }
  }
}
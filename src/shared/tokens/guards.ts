import type { AccessTokenPayload } from './types.js'

export function requireMfa(payload: AccessTokenPayload): void {
  if (!payload.mfaVerified) {
    throw new Error('MFA_REQUIRED')
  }
}
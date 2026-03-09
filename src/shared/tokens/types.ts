export interface AccessTokenPayload {
  sub: string
  sessionId: string
  projectId: string
  mfaVerified?: boolean
}
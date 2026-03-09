export interface VerifyTokenResult {
  valid: boolean
  payload?: {
    sub: string
    sessionId: string
    projectId: string
    mfaVerified?: boolean
  }
  error?: string
}
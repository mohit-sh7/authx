export interface WebAuthnRegisterOptionsResponse {
  options: unknown
}

export interface WebAuthnRegisterVerifyInput {
  credential: unknown
}

export interface WebAuthnLoginOptionsInput {
  identifier: string
}

export interface WebAuthnLoginVerifyInput {
  credential: unknown
}

export type WebAuthnErrorCode =
  | 'PROJECT_CONTEXT_REQUIRED'
  | 'USER_CONTEXT_REQUIRED'
  | 'CHALLENGE_NOT_FOUND'
  | 'CREDENTIAL_ALREADY_EXISTS'
  | 'CREDENTIAL_NOT_FOUND'
  | 'CREDENTIAL_REQUIRED'
  | 'VERIFICATION_FAILED'
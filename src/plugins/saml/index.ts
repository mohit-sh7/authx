export interface SamlAssertion {
  externalUserId: string
  email?: string
  attributes?: Record<string, string>
}

export interface SamlProviderConfig {
  issuer: string
  entryPoint: string
  cert: string
}

/**
 * Placeholder SAML verifier
 * Real implementation plugs in xml + signature validation
 */
export async function verifySamlResponse(
  _response: string,
  _config: SamlProviderConfig
): Promise<SamlAssertion> {
  throw new Error('SAML_NOT_IMPLEMENTED')
}
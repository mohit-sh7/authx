export type PolicyContext = {
  userId: string
  projectId: string
  orgId?: string
  role?: string
  action: string
  resource: string
}

export type PolicyResult =
  | { allowed: true }
  | { allowed: false; reason: string }

/**
 * Default policy engine (allow-by-default)
 * Can be replaced or extended later
 */
export function evaluatePolicy(
  ctx: PolicyContext
): PolicyResult {
  // Example hard rule
  if (ctx.action === 'DELETE_PROJECT' && ctx.role !== 'owner') {
    return { allowed: false, reason: 'INSUFFICIENT_ROLE' }
  }

  return { allowed: true }
}
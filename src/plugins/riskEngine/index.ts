export interface RiskContext {
  userId: string
  projectId: string
  ipAddress?: string
  userAgent?: string
  action: string
}

export interface RiskAssessment {
  score: number
  allow: boolean
  reasons?: string[]
}

export function assessRisk(
  ctx: RiskContext
): RiskAssessment {
  let score = 0
  const reasons: string[] = []

  if (!ctx.ipAddress) {
    score += 10
    reasons.push('MISSING_IP')
  }

  if (!ctx.userAgent) {
    score += 10
    reasons.push('MISSING_USER_AGENT')
  }

  return {
    score,
    allow: score < 50,
    ...(reasons.length > 0 ? { reasons } : {}),
  }
}
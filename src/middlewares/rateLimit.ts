import { Request, Response, NextFunction } from 'express'
import { fixedWindowRateLimit } from '../shared/rate-limit/index.js'

export interface RateLimitOptions {
  keyPrefix: string
  limit: number
  windowSeconds: number
}

/**
 * Generic rate limit middleware factory
 *
 * Example:
 * rateLimit({ keyPrefix: 'webauthn', limit: 10, windowSeconds: 60 })
 */
export function rateLimit(options: RateLimitOptions) {
  return async function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ) {
    const projectId = req.project?.id ?? 'anonymous'
    const ip = req.ip ?? 'unknown'

    const key = `${options.keyPrefix}:${projectId}:${ip}`

    const result = await fixedWindowRateLimit(
      key,
      options.limit,
      options.windowSeconds
    )

    if (!result.allowed) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        retryAt: result.resetAt,
      })
      return
    }

    next()
  }
}
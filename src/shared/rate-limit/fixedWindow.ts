import  {redis}  from '../../config/redis.js'
import type { RateLimitResult } from './types.js'

export async function fixedWindowRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const redisKey = `rate:${key}`

  const count = await redis.incr(redisKey)

  if (count === 1) {
    await redis.expire(redisKey, windowSeconds)
  }

  const ttl = await redis.ttl(redisKey)

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    resetAt: Date.now() + ttl * 1000,
  }
}
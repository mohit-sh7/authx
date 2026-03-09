export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetAt: number
}
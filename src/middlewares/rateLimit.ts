// src/middlewares/rateLimit.ts

import {
  Request,
  Response,
  NextFunction,
} from "express";

import {
  fixedWindowRateLimit,
} from "../shared/rate-limit/index.js";

export interface RateLimitOptions {
  keyPrefix: string;
  limit: number;
  windowSeconds: number;

  /**
   * Allow requests that do not provide
   * req.project OR projectId
   */
  allowAnonymous?: boolean;
}

export function rateLimit(
  options: RateLimitOptions
) {
  return async function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ) {
    const resolvedProjectId =
      req.project?.id ||
      req.body?.projectId ||
      (typeof req.query
        .projectId ===
      "string"
        ? req.query.projectId
        : null);

    if (
      !resolvedProjectId &&
      !options.allowAnonymous
    ) {
      return res
        .status(401)
        .json({
          error:
            "PROJECT_ID_REQUIRED",
        });
    }

    const projectId =
      resolvedProjectId ||
      "anonymous";

    const ip =
      req.ip || "unknown";

    const key = `${options.keyPrefix}:${projectId}:${ip}`;

    try {
      const result = await fixedWindowRateLimit(
        key,
        options.limit,
        options.windowSeconds
      );

      res.setHeader("X-RateLimit-Limit", String(options.limit));
      res.setHeader("X-RateLimit-Remaining", String(result.remaining));
      res.setHeader(
        "X-RateLimit-Reset",
        String(Math.ceil(result.resetAt / 1000))
      );

      if (!result.allowed) {
        const retryAfter = Math.max(
          1,
          Math.ceil((result.resetAt - Date.now()) / 1000)
        );
        res.setHeader("Retry-After", String(retryAfter));
        return res.status(429).json({
          error: "RATE_LIMITED",
          retryAt: result.resetAt,
        });
      }
    } catch (err) {
      console.error("Rate limit error (failing open):", err);
    }

    next();
  };
}
// src/modules/health/health.service.ts

import prisma from "../../config/prisma.js";
import { redis } from "../../config/redis.js";

export const healthService = {
  /**
   * Liveness probe
   */
  async checkHealth(): Promise<{ status: "ok" }> {
    return { status: "ok" };
  },

  /**
   * Readiness probe
   * Checks critical dependencies
   */
  async checkReadiness(): Promise<{
    database: "ok" | "down";
    redis: "ok" | "down";
  }> {
    let database: "ok" | "down" = "ok";
    let redisStatus: "ok" | "down" = "ok";

    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      database = "down";
    }

    try {
      await redis.ping();
    } catch {
      redisStatus = "down";
    }

    return {
      database,
      redis: redisStatus,
    };
  },
};
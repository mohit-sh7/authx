// src/modules/health/health.service.ts

import prisma from "../../config/prisma.js";
import { redis } from "../../config/redis.js";

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("TIMEOUT")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const healthService = {
  async checkHealth(): Promise<{ status: "ok" }> {
    return { status: "ok" };
  },

  async checkReadiness(): Promise<{
    database: "ok" | "down";
    redis: "ok" | "down";
  }> {
    let database: "ok" | "down" = "ok";
    let redisStatus: "ok" | "down" = "ok";

    try {
      await withTimeout(prisma.$queryRaw`SELECT 1`, 1500);
    } catch {
      database = "down";
    }

    try {
      await withTimeout(redis.ping(), 1500);
    } catch {
      redisStatus = "down";
    }

    return {
      database,
      redis: redisStatus,
    };
  },
};

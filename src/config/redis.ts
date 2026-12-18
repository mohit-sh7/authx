// src/config/redis.ts
import { createRequire } from "node:module";
import { env } from "./env.js";

const require = createRequire(import.meta.url);
const Redis = require("ioredis");

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 3,
  connectTimeout: 3000,
  commandTimeout: 3000,
  lazyConnect: env.IS_TEST,
  enableReadyCheck: false,
});

if (!env.IS_TEST) {
  redis.on("connect", () => {
    console.log("Redis connected");
  });

  redis.on("error", (err: Error) => {
    console.error("Redis error:", err.message);
  });
}

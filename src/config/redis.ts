// src/config/redis.ts
import { createRequire } from "node:module";
import { env } from "./env.js";

const require = createRequire(import.meta.url);

// ioredis is CommonJS → must be required
const Redis = require("ioredis");

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

redis.on("connect", () => {
  console.log("Redis connected");
});

redis.on("error", (err: Error) => {
  console.error("Redis error:", err.message);
});
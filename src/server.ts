// src/utils/server.ts

import { createApp } from "./app.js";
import { env } from "./config/env.js";
import prisma from "./config/prisma.js";
import { redis } from "./config/redis.js";

const app = createApp();
const port = env.PORT ?? 3000;

const server = app.listen(port, () => {
  console.log(`AuthX server running on port ${port}`);
});

async function shutdown(signal: string) {
  console.log(`\n${signal} received. Shutting down gracefully...`);

  server.close(async () => {
    try {
      await prisma.$disconnect();
      await redis.quit();
      console.log("Shutdown complete.");
      process.exit(0);
    } catch (err) {
      console.error("Shutdown error:", err);
      process.exit(1);
    }
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
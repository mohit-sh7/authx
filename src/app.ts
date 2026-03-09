import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";

import { requestLogger } from "./middlewares/requestLogger.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { corsPerProject } from "./middlewares/corsPerProject.js";
import { registerRoutes } from "./routes.js";

export function createApp() {
  const app = express();

  // ✅ Parse JSON
  app.use(express.json());

  // ✅ Parse Cookies (REQUIRED for refresh tokens)
  app.use(cookieParser());

  // ✅ Proper CORS configuration (REQUIRED for cookies)
  app.use(
    cors({
      origin: "http://localhost:5173", // Vite frontend
      credentials: true,              // Allow cookies
    })
  );

  // Optional logging
  app.use(requestLogger);

  // Your project-based CORS / key middleware
  app.use(corsPerProject);

  // Register all routes
  registerRoutes(app);

  // Global error handler
  app.use(errorHandler);

  return app;
}
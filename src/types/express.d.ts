// src/types/express.d.ts

import type {
  Project,
  User,
  Session,
  ApiKey,
  Organization,
  PlatformUser,
} from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      project?: Project;
      projectKey?: ApiKey;
      sessionId?: string;

      user?: User;
      session?: Session;

      orgKey?: ApiKey;
      organization?: Organization;

      mfaVerified?: boolean;
      platformUser?: PlatformUser;
    }
  }
}

export {};

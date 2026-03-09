// src/types/express.d.ts

import { Project, User, Session, ApiKey, Organization } from "@prisma/client";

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
    }
  }
}

export {};

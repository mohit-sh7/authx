import type { Express } from 'express'

import { usersRoutes } from './modules/users/users.routes.js'
import projectsRoutes from './modules/projects/projects.routes.js'
import orgsRoutes from './modules/organizations/orgs.routes.js'
import healthRoutes from "./modules/health/health.routes.js";
import mfaRoutes from './modules/mfa/mfa.routes.js'
import sessionsRoutes from './modules/sessions/sessions.routes.js'
import auditRoutes from './modules/audit/audit.routes.js'
import apiKeysRoutes from './modules/apiKeys/apiKeys.routes.js'
import { webauthnRoutes } from './modules/webauthn/webauthn.routes.js'

import authRoutes from './modules/auth/auth.routes.js'

export function registerRoutes(app: Express) {
app.use("/", healthRoutes);
  app.use('/v1/auth', authRoutes)
  app.use('/v1/users', usersRoutes)
  app.use('/v1/projects', projectsRoutes)
  app.use('/v1/orgs', orgsRoutes)
  app.use('/v1/mfa', mfaRoutes)
  app.use('/v1/sessions', sessionsRoutes)
  app.use('/v1/audit', auditRoutes)
  app.use('/v1/api-keys', apiKeysRoutes)
  app.use('/v1/webauthn', webauthnRoutes)
}
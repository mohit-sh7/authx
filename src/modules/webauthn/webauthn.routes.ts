// src/modules/webauthn/webauthn.routes.ts
import { Router } from 'express'
import { WebAuthnController } from './webauthn.controller.js'
import { rateLimit } from '../../middlewares/rateLimit.js'
import { authenticateUser } from '../../middlewares/authenticateUser.js'

const router = Router()
const controller = new WebAuthnController()

const webauthnRateLimit = rateLimit({
  keyPrefix: 'webauthn',
  limit: 10,
  windowSeconds: 60,
})

// Fix #8: register routes require an authenticated user
router.post(
  '/register/options',
  webauthnRateLimit,
  authenticateUser,
  controller.registerOptions.bind(controller),
)

router.post(
  '/register/verify',
  webauthnRateLimit,
  authenticateUser,
  controller.registerVerify.bind(controller),
)

// Login routes are unauthenticated by design
router.post(
  '/login/options',
  webauthnRateLimit,
  controller.loginOptions.bind(controller),
)

router.post(
  '/login/verify',
  webauthnRateLimit,
  controller.loginVerify.bind(controller),
)

export { router as webauthnRoutes }
import { Router } from 'express'
import { WebAuthnController } from './webauthn.controller.js'
import { rateLimit } from '../../middlewares/rateLimit.js'

const router = Router()
const controller = new WebAuthnController()

const webauthnRateLimit = rateLimit({
  keyPrefix: 'webauthn',
  limit: 10,
  windowSeconds: 60,
})

router.post(
  '/register/options',
  webauthnRateLimit,
  controller.registerOptions.bind(controller)
)

router.post(
  '/register/verify',
  webauthnRateLimit,
  controller.registerVerify.bind(controller)
)

router.post(
  '/login/options',
  webauthnRateLimit,
  controller.loginOptions.bind(controller)
)

router.post(
  '/login/verify',
  webauthnRateLimit,
  controller.loginVerify.bind(controller)
)

export { router as webauthnRoutes }
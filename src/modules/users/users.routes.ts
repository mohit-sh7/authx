import { Router } from 'express'
import { UsersController } from './users.controller.js'
import { authenticateUser } from '../../middlewares/authenticateUser.js'
import { requireMfa } from '../../middlewares/requireMfa.js'
import { rateLimit } from '../../middlewares/rateLimit.js'

const router = Router()
const controller = new UsersController()

const userMutationRateLimit = rateLimit({
  keyPrefix: 'users',
  limit: 10,
  windowSeconds: 60,
})

router.post(
  '/',
  authenticateUser,
  userMutationRateLimit,
  controller.createUser.bind(controller)
)

router.get(
  '/',
  authenticateUser,
  controller.listUsers.bind(controller)
)

router.patch(
  '/:userId/disable',
  authenticateUser,
  requireMfa,
  userMutationRateLimit,
  controller.disableUser.bind(controller)
)

router.patch(
  '/:userId/enable',
  authenticateUser,
  requireMfa,
  userMutationRateLimit,
  controller.enableUser.bind(controller)
)

router.delete(
  '/:userId',
  authenticateUser,
  requireMfa,
  userMutationRateLimit,
  controller.deleteUser.bind(controller)
)

export { router as usersRoutes }
// src/modules/users/users.routes.ts

import { Router } from "express";
import { UsersController } from "./users.controller.js";
import { rateLimit } from "../../middlewares/rateLimit.js";

const router = Router();
const controller = new UsersController();

const userMutationRateLimit = rateLimit({
  keyPrefix: "users",
  limit: 10,
  windowSeconds: 60,
});

router.post(
  "/",
  userMutationRateLimit,
  controller.createUser.bind(controller)
);

router.get("/", controller.listUsers.bind(controller));

router.get("/:userId", controller.getUser.bind(controller));

router.patch(
  "/:userId/disable",
  userMutationRateLimit,
  controller.disableUser.bind(controller)
);

router.patch(
  "/:userId/enable",
  userMutationRateLimit,
  controller.enableUser.bind(controller)
);

router.delete(
  "/:userId",
  userMutationRateLimit,
  controller.deleteUser.bind(controller)
);

export { router as usersRoutes };

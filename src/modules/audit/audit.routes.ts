import { Router } from "express"
import type { AuditEventType } from "@prisma/client"
import { queryAuditLogs } from "./audit.service.js"

import { authenticateUser } from "../../middlewares/authenticateUser.js"
import { requireOrgRole } from "../../middlewares/requireOrgRole.js"
import { rateLimit } from "../../middlewares/rateLimit.js"

const router = Router()

const auditRateLimit = rateLimit({
  keyPrefix: "audit",
  limit: 30,
  windowSeconds: 60,
})

router.get(
  "/",
  authenticateUser,
  requireOrgRole(["owner", "admin"]),
  auditRateLimit,
  async (req, res, next) => {
    try {
      if (!req.project) {
        res.status(401).json({ error: "PROJECT_CONTEXT_REQUIRED" })
        return
      }

      const query: any = {}

      if (typeof req.query.event === "string") {
        query.event = req.query.event as AuditEventType
      }

      if (typeof req.query.userId === "string") {
        query.userId = req.query.userId
      }

      if (typeof req.query.from === "string") {
        const date = new Date(req.query.from)
        if (!isNaN(date.getTime())) query.from = date
      }

      if (typeof req.query.to === "string") {
        const date = new Date(req.query.to)
        if (!isNaN(date.getTime())) query.to = date
      }

      if (typeof req.query.limit === "string") {
        const limit = Number(req.query.limit)
        query.limit = Math.min(limit, 200)
      }

      const result = await queryAuditLogs(req.project, query)

      res.json(result)
    } catch (err) {
      next(err)
    }
  }
)

export default router
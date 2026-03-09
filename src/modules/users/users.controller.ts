import { Request, Response, NextFunction } from 'express'
import { UsersService } from './users.service.js'

const usersService = new UsersService()

export class UsersController {

  async createUser(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.project) {
        res.status(401).json({ error: 'PROJECT_CONTEXT_REQUIRED' })
        return
      }

      const user = await usersService.createUser({
        projectId: req.project.id
      })

      res.status(201).json({ user })
    } catch (err) {
      next(err)
    }
  }

  async listUsers(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.project) {
        res.status(401).json({ error: 'PROJECT_CONTEXT_REQUIRED' })
        return
      }

      const limit = Number(req.query.limit ?? 20)
      const rawCursor = req.query.cursor
      const includeDeleted = req.query.includeDeleted === 'true'

      const cursor =
        typeof rawCursor === 'string' ? rawCursor : undefined

      const users = await usersService.listUsers(req.project.id, {
        limit,
        ...(cursor ? { cursor } : {}),
        ...(includeDeleted ? { includeDeleted } : {})
      })

      res.json({ users })
    } catch (err) {
      next(err)
    }
  }

  async disableUser(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.project) {
        res.status(401).json({ error: 'PROJECT_CONTEXT_REQUIRED' })
        return
      }

      const rawUserId = req.params.userId

      if (typeof rawUserId !== 'string') {
        res.status(400).json({ error: 'INVALID_USER_ID' })
        return
      }

      await usersService.toggleUserStatus(
        req.project.id,
        rawUserId,
        false
      )

      res.status(204).send()
    } catch (err) {
      next(err)
    }
  }

  async enableUser(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.project) {
        res.status(401).json({ error: 'PROJECT_CONTEXT_REQUIRED' })
        return
      }

      const rawUserId = req.params.userId

      if (typeof rawUserId !== 'string') {
        res.status(400).json({ error: 'INVALID_USER_ID' })
        return
      }

      await usersService.toggleUserStatus(
        req.project.id,
        rawUserId,
        true
      )

      res.status(204).send()
    } catch (err) {
      next(err)
    }
  }

  async deleteUser(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.project) {
        res.status(401).json({ error: 'PROJECT_CONTEXT_REQUIRED' })
        return
      }

      const rawUserId = req.params.userId

      if (typeof rawUserId !== 'string') {
        res.status(400).json({ error: 'INVALID_USER_ID' })
        return
      }

      await usersService.softDeleteUser(
        req.project.id,
        rawUserId
      )

      res.status(204).send()
    } catch (err) {
      next(err)
    }
  }
}
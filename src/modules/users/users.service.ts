import prisma from '../../config/prisma.js'
import { SessionStatus } from '@prisma/client'
import {
  CreateUserInput,
  ListUsersQuery,
  UsersServiceErrorCode
} from './users.types.js'

export class UsersService {

  async createUser(input: CreateUserInput) {
    const user = await prisma.user.create({
      data: { projectId: input.projectId }
    })

    return {
      id: user.id,
      projectId: user.projectId,
      createdAt: user.createdAt
    }
  }

  async getUserById(projectId: string, userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        authMethods: { where: { deletedAt: null } },
        mfaMethods: { where: { deletedAt: null } },
        memberships: true
      }
    })

    if (!user) throw this.error('USER_NOT_FOUND')
    if (user.projectId !== projectId) throw this.error('PROJECT_MISMATCH')
    if (user.deletedAt) throw this.error('USER_DELETED')

    return {
      id: user.id,
      projectId: user.projectId,
      createdAt: user.createdAt,
      authMethods: user.authMethods,
      mfaMethods: user.mfaMethods,
      memberships: user.memberships
    }
  }

  async listUsers(projectId: string, query: ListUsersQuery) {
    const where = {
      projectId,
      ...(query.includeDeleted ? {} : { deletedAt: null })
    }

    const users = await prisma.user.findMany({
      where,
      take: query.limit,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      orderBy: { createdAt: 'asc' },
      include: {
        authMethods: { where: { deletedAt: null } },
        mfaMethods: { where: { deletedAt: null } },
        sessions: {
          where: { status: SessionStatus.ACTIVE },
          orderBy: { createdAt: 'desc' },
          take: 1
        }
      }
    })

    return users.map(u => ({
      id: u.id,
      email: u.authMethods[0]?.identifier ?? null,
      status: u.deletedAt ? 'disabled' : 'active',
      mfaEnabled: u.mfaMethods.length > 0,
      lastLoginAt: u.sessions[0]?.createdAt ?? null,
      createdAt: u.createdAt
    }))
  }

  async toggleUserStatus(projectId: string, userId: string, enable: boolean) {
    const user = await prisma.user.findUnique({
      where: { id: userId }
    })

    if (!user) throw this.error('USER_NOT_FOUND')
    if (user.projectId !== projectId)
      throw this.error('PROJECT_MISMATCH')

    await prisma.user.update({
      where: { id: userId },
      data: {
        deletedAt: enable ? null : new Date()
      }
    })

    if (!enable) {
      await prisma.session.updateMany({
        where: {
          userId,
          projectId,
          status: SessionStatus.ACTIVE
        },
        data: { status: SessionStatus.REVOKED }
      })
    }
  }

  async softDeleteUser(projectId: string, userId: string) {
    await this.toggleUserStatus(projectId, userId, false)
  }

  private error(code: UsersServiceErrorCode) {
    const err = new Error(code) as Error & { code: UsersServiceErrorCode }
    err.code = code
    return err
  }
}
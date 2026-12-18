export interface UserDTO {
  id: string
  projectId: string
  createdAt: Date
  deletedAt?: Date
}

export interface AuthMethodSummary {
  id: string
  type: string
  identifier?: string
  createdAt: Date
}

export interface MfaMethodSummary {
  id: string
  type: 'TOTP' | 'EMAIL'
  createdAt: Date
}

export interface MembershipSummary {
  id: string
  organizationId: string
  role: string
  createdAt: Date
}

export interface UserWithRelationsDTO extends UserDTO {
  authMethods: AuthMethodSummary[]
  mfaMethods: MfaMethodSummary[]
  memberships: MembershipSummary[]
}

export interface CreateUserInput {
  projectId: string
  email?: string
  password?: string
}

export interface ListUsersQuery {
  limit: number
  cursor?: string
  includeDeleted?: boolean
}

export type UsersServiceErrorCode =
  | 'USER_NOT_FOUND'
  | 'USER_DELETED'
  | 'PROJECT_MISMATCH'
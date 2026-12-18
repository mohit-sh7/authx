// src/modules/auth/auth.validators.ts

import { z } from "zod"

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
})

export const loginSchema = z.object({
  identifier: z.string(),
  credential: z.string(),
  device: z.object({
    ip: z.string().optional(),
    userAgent: z.string().optional()
  }).optional()
})

export const emailOnlySchema = z.object({
  email: z.string().email()
})

export const passwordResetConfirmSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(8)
})

export const magicLinkVerifySchema = z.object({
  token: z.string().min(1)
})

export const acceptInviteSchema = z.object({
  token: z.string().min(1)
})

export const verifyJitSchema = z.object({
  token: z.string().min(1).optional(),
  required_roles: z
    .array(z.enum(["viewer", "analyst", "approver", "admin"]))
    .optional(),
  tenant_id: z.string().min(1).optional(),
})
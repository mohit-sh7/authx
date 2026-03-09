import { z } from "zod";

export const loginSchema = z.object({
  identifier: z.string(), // email or username
  credential: z.string(), // password
  device: z.object({
    ip: z.string().optional(),
    userAgent: z.string().optional()
  }).optional()
});

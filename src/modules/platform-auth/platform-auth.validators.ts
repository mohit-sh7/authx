// src/modules/platform-auth/platform-auth.validators.ts

import { z } from "zod";

export const platformRegisterSchema =
  z.object({
    name: z
      .string()
      .min(2)
      .max(60),

    email: z
      .string()
      .email(),

    password: z
      .string()
      .min(8),
  });

export const platformLoginSchema =
  z.object({
    email: z
      .string()
      .email(),

    password: z
      .string()
      .min(8),
  });

export const passkeyRegisterOptionsSchema =
  z.object({
    email: z
      .string()
      .email(),
  });

export const passkeyRegisterVerifySchema =
  z.object({
    email: z
      .string()
      .email(),
    credential: z.any(), // Adjust the type based on your actual credential structure
  });

export const passkeyLoginOptionsSchema =
  z.object({
    email: z
      .string()
      .email(),
  });

export const passkeyLoginVerifySchema =
  z.object({
    email: z
      .string()
      .email(),
    credential: z.any(), // Adjust the type based on your actual credential structure
  });
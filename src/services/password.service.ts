// src/services/password.service.ts
import argon2 from "argon2";

export const passwordService = {
  async hash(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 3,
      parallelism: 1,
    });
  },

  async verify(password: string, hash: string): Promise<boolean> {
    return argon2.verify(hash, password);
  },
};
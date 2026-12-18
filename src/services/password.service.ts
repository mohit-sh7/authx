// src/services/password.service.ts
import argon2 from "argon2";
import bcrypt from "bcrypt";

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
    if (!hash) return false;

    if (hash.startsWith("$2a$") || hash.startsWith("$2b$") || hash.startsWith("$2y$")) {
      return bcrypt.compare(password, hash);
    }

    if (hash.startsWith("$argon2")) {
      return argon2.verify(hash, password);
    }

    return false;
  },
};

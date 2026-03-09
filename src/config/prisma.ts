import { PrismaClient } from '@prisma/client';

/**
 * Global Prisma Client Singleton
 * Prevents multiple instances during development HMR.
 */

declare global {
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

const prisma = global.prisma || new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
});

if (process.env.NODE_ENV !== 'production') global.prisma = prisma;

export default prisma;
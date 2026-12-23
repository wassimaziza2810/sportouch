import './env.js';
import { PrismaClient } from '@prisma/client';

// Singleton Prisma client to prevent exhausting DB connections in watch mode
const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__sportouchPrisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__sportouchPrisma = prisma;
}

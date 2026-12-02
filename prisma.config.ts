import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma CLI configuration (Prisma 7). DATABASE_URL is read from the environment or
 * `.env` (see `.env.example`). It is optional here so `prisma generate` works in CI
 * and on fresh clones; migrate commands fail clearly when it is missing.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});

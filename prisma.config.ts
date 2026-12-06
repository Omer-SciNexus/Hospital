import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Same files Next.js reads. .env.local wins over .env; real env vars win over both.
config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Only migrate/studio need the URL; `prisma generate` works without it.
  datasource: { url: process.env.DATABASE_URL },
});

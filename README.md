# Jobin — Job Scam Verification System

A production-grade, explainable Job Scam Verification System built as a `pnpm` monorepo powered by **Supabase** (Auth, PostgreSQL, Storage).

## Architecture

- `apps/web` — Next.js + TypeScript + Tailwind CSS frontend
- `apps/api` — NestJS + TypeScript + Prisma + Supabase backend & async verification pipeline
- `packages/shared` — Shared TypeScript contracts, Zod schemas, and constants

## Quick Start (No Docker Required)

1. **Create a Supabase project** at https://supabase.com and create a Storage bucket named `job-uploads` (private).

2. **Copy environment variables**
   ```bash
   cp .env.example .env
   ```
   Fill in `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

3. **Install dependencies**
   ```bash
   pnpm install
   ```

4. **Generate Prisma client, run migrations, and seed**
   ```bash
   pnpm db:generate
   pnpm db:migrate
   pnpm db:seed
   ```

5. **Run in development**
   ```bash
   pnpm dev
   ```
   - Web: `http://localhost:3000`
   - API: `http://localhost:4000/api`

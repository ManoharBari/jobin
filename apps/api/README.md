# `@jobin/api`

NestJS backend API for the Jobin Job Scam Verification System, backed by Supabase (PostgreSQL, Auth, Storage).

## Modules

- `src/supabase` — `SupabaseService` for Supabase Auth & Storage (`job-uploads` bucket).
- `src/auth` — Supabase Auth signup, login, refresh, logout, `JwtAuthGuard`, `OptionalJwtAuthGuard`, `RolesGuard`.
- `src/ingestion` — DNS-rebind-safe `SsrfGuard`, URL fetcher with `robots.txt` & login-wall detection, `FileParserService` (PDF, DOCX, PNG/JPG OCR).
- `src/pipeline` — Simple in-process async pipeline orchestrating `ingest -> extract -> verify -> analyse -> score` with DI interfaces (`IJobExtractor`, `IVerificationRunner`, `IContentAnalyser`, `IRiskScorer`) and Module 1 stubs.
- `src/submissions` — `POST /api/submissions`, `GET /api/submissions`, `GET /api/submissions/:id`, `GET /api/submissions/:id/result`.

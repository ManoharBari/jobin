# Admin & Moderation Module (`src/admin`, `src/reports`)

- **Scam Reporting (`POST /api/reports`)**: Rate-limited, XSS-sanitised, entity-normalised, duplicate-checked, and created as `pending`.
- **Admin Endpoints (`/api/admin/*`)**: Protected by `JwtAuthGuard` + `RolesGuard` (`@Roles('admin')`); every mutation is recorded in `AuditLog`.
- **Versioning**: `RuleSet` stores versioned `content_rules` and `scoring_config` payloads with activation/rollback; historical `RiskResult` rows keep their `scoringVersion`.

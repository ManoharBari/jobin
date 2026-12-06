# Verification Engine (`src/verification`)

Pluggable, resilient verification orchestrator (`VerificationOrchestratorService`) running all `VerificationChecker` implementations in parallel with:
- Per-check timeout (`VERIFICATION_CHECK_TIMEOUT_MS`, default `8000ms`)
- Exponential backoff retries
- Per-provider circuit breaker (`CircuitBreakerRegistry`)
- TTL caching (`ICacheStore`, default `InMemoryTtlCacheStore`)
- SSRF-safe outbound HTTP (`SafeHttpClient`)
- Graceful degradation (`status: 'incomplete'` on provider failure or missing API key)

## Providers, Quotas, Cost & Configuration

| Checker | Provider / Source | Cache TTL | Cost / Quota | Env Configuration |
| :--- | :--- | :--- | :--- | :--- |
| `email-domain-checker` | Internal policies + `ListEntry` DB | None | Free (local) | Built-in |
| `email-dns-auth-checker` | DNS MX / SPF / DMARC (`node:dns`) | 1h | Free | Built-in |
| `phone-validation-checker` | Format + `ListEntry` DB | None | Free (local) | Built-in |
| `domain-rdap-checker` | Public RDAP (`rdap.org`) | 24h | Free (rate-limited) | Built-in |
| `ssl-certificate-checker` | TLS handshake (`node:tls`) | 12h | Free (local) | Built-in |
| `domain-typosquatting-checker` | Edit distance + Unicode confusables | None | Free (local) | Built-in |
| `url-reputation-checker` | Google Safe Browsing API v4 | 6h | Free tier: 10k req/day | `GOOGLE_SAFE_BROWSING_API_KEY`, `FEATURE_SAFE_BROWSING=true` |
| `company-registry-checker` | OpenCorporates / MCA adapter | 7d | Paid / limited free tier | `OPENCORPORATES_API_KEY`, `FEATURE_OPENCORPORATES=true` |
| `company-website-presence-checker` | `SafeHttpClient` + brand check | 7d | Free | Built-in |
| `company-complaints-checker` | Pluggable `IComplaintsProvider` | 7d | Depends on provider | Inject `COMPLAINTS_PROVIDER` |
| `recruiter-presence-checker` | Pluggable `IRecruiterNetworkProvider` | 7d | Official API only | Inject `RECRUITER_NETWORK_PROVIDER` |
| `scam-reports-checker` | PostgreSQL `ScamReport` (`pg_trgm`) | None | Free (local DB) | Built-in |

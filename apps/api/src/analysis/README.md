# JD Content Analysis Module (`src/analysis`)

Deterministic, explainable rule engine that inspects `ExtractedJob` for suspicious job-scam patterns and outputs `CheckResult[]` with exact `matchedSpans` (`{ ruleId, text, start, end }`).

## Versioned Rule Categories (`rules/default-rules.v1.json`)
- **Payment requests** (`pay_registration_training_fee`, `pay_upi_crypto_giftcard`)
- **Fake-offer patterns** (`offer_no_interview_guaranteed`, `offer_urgency_instant_joining`, `offer_upfront_sensitive_docs`)
- **Off-platform pressure** (`off_platform_messaging`, `personal-email-domain`)
- **Unrealistic salary** (`unrealistic-salary-benchmark` using `rules/salary-benchmarks.v1.json`)
- **Low-quality signals** (`low-quality-signals`: missing company/website, excessive ALL CAPS, excessive emojis, spam punctuation)
- **Optional ML/LLM classifier** (`ILlmContentClassifier`, add-on only, never the sole signal)

Rules are keyed by language (`patternsByLang.en`) so Hindi (`hi`) and Marathi (`mr`) patterns can be added without code changes.

# Extraction Module (`src/extraction`)

Extracts structured `ExtractedJob` fields with per-field confidence (`0..1`) from `IngestedContent`.

## Extraction Order
1. **JSON-LD `JobPosting`, OpenGraph, and `<meta>` tags** (confidence `0.70–0.95`)
2. **HTML heuristics & labeled text lines** (`Company:`, `Role:`, `CTC:`, etc., confidence `0.70–0.80`)
3. **Regex extractors** for emails, phone numbers, company URLs, and salary ranges (INR LPA/CTC, INR monthly/daily, USD/GBP/EUR annual/hourly/daily)
4. **Optional LLM fallback** (`ILlmExtractorProvider`, capped at `0.65` confidence, Zod-validated JSON output, untrusted-data delimiters to mitigate prompt injection)

Missing fields remain `null` with confidence `0`.

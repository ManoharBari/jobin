# Risk Scoring Module (`src/scoring`)

Deterministic, pure-function risk scoring and explanation engine (`computeRiskResult`).

- **Group Weights (`scoring-config.v1.json`)**: Content `30%`, Website `20%`, Email/Phone `20%`, Company `20%`, Recruiter `10%`.
- **Classification**: Low (`0–33`), Medium (`34–66`), High (`67–100`).
- **High-Risk Overrides**: Upfront fee request, blacklisted contact, known malicious/typosquatted domain, or approved scam-report match forces at least High Risk (`>= 75`).
- **Confidence**: Reduced when checks return `'incomplete'` or key fields are missing; attaches an `"Insufficient data"` caveat below `0.50`.

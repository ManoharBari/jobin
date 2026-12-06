# `@jobin/web`

Next.js + TypeScript + Tailwind CSS frontend for Jobin.

## Pages
- `/` — Job submission (URL, Paste Text, Upload File) + live pipeline progress.
- `/submissions/[id]` — Risk score gauge, confidence & insufficient-data caveats, top reasons & expandable evidence, editable extracted fields with re-run, highlighted suspicious spans, check checklist, scam reporting, and feedback.
- `/history` — Saved verification history with delete record & delete account/data.
- `/login` & `/signup` — Supabase-backed authentication.

# EconCheck Agent (LLM) — HackOdisha 6.0

A tutor agent for Econometrics Chapter 1 that doesn't just mark answers right
or wrong: it **diagnoses the exact misconception behind a wrong answer**
(LLM-generated, grounded only in the Chapter 1 notes), remembers
**per-concept mastery**, asks the next question about your **weakest
concept**, **generates adaptive questions** on the spot, and gives teachers a
**misconception heatmap** from exported session JSONs.

**Live demo:** https://hackodisha.tail2f727c.ts.net

- Practice (`/`): start / practice / summary, visible agent loop
  (Understand → Plan → Act → Adapt), chat + agent log, mastery panel,
  challenge-the-diagnosis, session JSON export.
- Teacher (`/teacher`): paste/upload multiple student session JSONs →
  per-concept average-mastery heat bars, top-5 misconceptions,
  most-challenged diagnoses. A clearly-labelled sample-data button is
  included for demo purposes (sample data is marked as sample, never
  presented as real).
- Voice Claim (`/claim`, Gnani PS2): voice-first motor insurance claim
  intake after a road accident — narrate by voice, Gnani Prisma STT
  transcribes, Gnani Evon (evon-v3.5) extracts 7 fields (policy number,
  plate, time, location, damage, third party, injuries), missing fields
  are asked one by one, corrections by voice/text, Gnani Timbre TTS reads
  the confirmation back. Injuries pause intake with a 112 prompt.
  Synthetic demo data only; no payout is promised. Without `GNANI_API_KEY`
  voice is disabled+labelled and extraction falls back to labelled rules.
- Settings (`/settings`): bring your own Gemini/DeepSeek key (BYOK, stored
  in `localStorage` only, sent in the request body; server environment keys
  take precedence).

## How the LLM parts stay honest

- **Grounded diagnosis** (`app/api/diagnose`): the prompt's grounding is
  hard-coded server-side from the question bank's `explain`/`misconception`
  fields (the Chapter 1 notes + annotated misconceptions). If a student's
  wrong answer matches **no** annotated misconception, the model must say so
  explicitly and set `matchedKnownMisconception: false` — inventing a
  misconception is forbidden in the prompt and re-checked server-side.
  Output is structured JSON (`diagnosisTitle / whyThisAnswer / misconception
  / nextStep / matchedKnownMisconception`), rendered field by field.
- **Visible fallback**: on any failure (no key, provider error, timeout,
  unparseable JSON) the API returns the prototype's rule-based diagnosis with
  `source: "rule"` and the on-screen label
  **“Rule-based diagnosis (LLM unavailable)”** — never a blank or an error.
  Correct answers get brief LLM-or-rule feedback the same way.
- **Validated generation** (`app/api/generate-question`): generated MCQs are
  validated server-side (exactly 4 distinct options, answer index 0–3,
  non-empty explain/misconception, question text not a duplicate of anything
  seen), retried once with the validation errors fed back, then fall back to
  a remaining bank question returned as `source: "bank-fallback"` and
  labelled in the UI. LLM variants only appear after Q11 in the flow.
- **Model routing** (`lib/ai.ts`): fast calls
  `gemini-4-hydrogen → deepseek-flash → gemini-3.5-flash`, hard calls
  `gemini-4-carbon → deepseek-v4-pro`; fallback only on 404/429/5xx,
  401/403 are hard errors; Gemini `maxOutputTokens ≥ 8192`.

## Pre-existing vs built during HackOdisha (honest split)

**Pre-existing (before the hackathon, reused):**

- The 10-question Chapter 1 bank + labelled Q11 template variant, with
  English/Chinese text and misconception annotations — from the Dubai Create
  AI Agents Championship EconCheck prototype (`lib/questions.ts`, ported
  verbatim, types added).
- The pure agent logic (`createState / selectNext / applyAnswer /
  challengeLast / summary`, mastery 50 ±15 clamped 0–100, weakest-concept
  selection, challenge undo) — same prototype (`lib/agent.ts`, logic
  unchanged, types added).
- The model-routing table and provider call code — from Ryze Study Buddy's
  `lib/ai.ts` (adapted during the hackathon for dual-provider BYOK,
  fallback-only-on-404/429/5xx, and call timeouts).
- The interface structure (loop strip, chat, question card, mastery panel,
  agent log, Demo script button) and the 10 core test checks — same
  prototype, rewritten as React components / `test/test-core.mjs`.

**Built during HackOdisha 6.0 (the new work):**

- LLM diagnosis backend with hard grounding rules, structured output, the
  “no known misconception matched” behaviour, and the visible rule-based
  fallback (`app/api/diagnose`, `lib/diagnosis.ts`).
- Adaptive LLM question generation with server-side validation, one retry,
  and labelled bank fallback (`app/api/generate-question`,
  `lib/validate-question.ts`).
- Teacher misconception heatmap over imported session JSONs, with labelled
  sample data (`app/teacher`).
- The Next.js App Router + TypeScript + Tailwind application shell, BYOK
  settings, session JSON export/import format (`app/`, `components/`,
  `lib/store.ts`), and the demo video / submission materials.

This is the same idea as the Dubai EconCheck prototype but a different
implementation: the prototype was a static, rule-based page; this is the
LLM version built inside the hackathon window.

## Run it locally

```bash
npm install
cp .env.example .env.local   # optional: add GEMINI_API_KEY / DEEPSEEK_API_KEY
npm run dev                  # http://localhost:3000
```

Without any key the app still runs end to end — diagnoses show the labelled
rule-based fallback and adaptive questions fall back to the bank. Judges can
also paste their own key on the Settings page (BYOK).

Environment variables (server-side, take precedence over BYOK):

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Gemini provider key |
| `DEEPSEEK_API_KEY` | DeepSeek provider key |

## Tests & build

```bash
npm test        # 10 core checks (bank, demo beats Q10→Q11, challenge, selection, full session)
npm run build   # production build
```

Demo script beat (must always work): **Demo script** button → Q10 answered
“Correlation equals causation” (wrong) → diagnosis → Traps mastery 50 → 35 →
Next question is Q11 → answered correctly → Traps back to 50.

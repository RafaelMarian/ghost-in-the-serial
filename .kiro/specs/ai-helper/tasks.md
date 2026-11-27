# Implementation Plan: AI Helper (the Ghost)

Prerequisite: emulator-core tasks 1–10 and retro-ui tasks 1–5 are done (snapshot, `diffSnapshots`).

Rules for every task:
- Tests first (`tests/ai/*.test.ts`), no network and no key in tests.
- `src/ai/` stays free of DOM; `netlify/functions/explain.mts` stays free of imports from `src/`.

- [x] 1. Prompt builder
  - [x] 1.1 Tests first: contents (text, bytes, meaning, changed flags with before/after), system prompt rules, SFR names, null `before`, only snapshot values, source cap and 6 KB bound, self-loop and warnings.
  - [x] 1.2 Implement `buildPrompt`, `collectChanges`, `isSelfLoop`, hex helpers, byte-safe capping.
  - _Requirements: 1.1–1.2, 1.4, 4.1–4.6_
- [x] 2. Offline ghost
  - [x] 2.1 Tests first: ADD with changes, port write, self-loop, illegal opcode, breakpoint, warnings, no previous snapshot.
  - [x] 2.2 Implement `offlineExplain`.
  - _Requirements: 1.3, 3.1–3.5_
- [x] 3. Browser client
  - [x] 3.1 Tests first: success, timeout, 500, 429 prefix, network error, malformed answer, availability probe and cache.
  - [x] 3.2 Implement `askGhost`, `aiAvailable`, `resetAiAvailableCache`.
  - _Requirements: 5.1–5.6_
- [x] 4. Serverless function
  - [x] 4.1 Tests first: GET flag, Bedrock Converse with bearer token, OpenAI-compatible, rate limit and sliding window, 413, 400, 503, 502, cross-origin 403, no secret in errors.
  - [x] 4.2 Implement `resolveProvider`, `callModel`, `createHandler` and the Netlify default export; `netlify.toml` redirect; `netlify/tsconfig.json`.
  - _Requirements: 2.1–2.6, 6.1–6.7_
- [x] 5. UI
  - "Ask the Ghost" button, bubble with two questions, badge, availability tooltip, busy lock, Escape.
  - _Requirements: 7.1–7.6_
- [x] 6. Documentation (`docs/AI_SETUP.md`)
  - Variables for both providers, steps, limits, cost, local testing; links to the AWS documents that were checked.
  - _Requirements: 6.8_
- [x] 7. Purity and secrets check
  - No key in the browser bundle; the function never logs or echoes the key or prompt (tested).
  - _Requirements: 2.1, 2.4, 8.1_
- [ ] 8. Property test: prompt size and shape (fast-check)
  - For random programs, random step counts, random source text (including quotes, backslashes, newlines and non-ASCII) and random questions, `buildPrompt` returns `user` that parses as JSON and whose size plus the system prompt is at most `MAX_PROMPT_BYTES`.
  - _Requirements: 4.4, 4.7_
- [ ] 9. Property test: rate limiter
  - For random sequences of request times from one IP, the number of requests passed to the model in any 60 s window is at most 10, and the request after the window slides is accepted.
  - _Requirements: 2.2, 8.3_
- [ ] 10. Live check with a real provider (human, needs a key)
  - Deploy to Netlify, set the variables from `docs/AI_SETUP.md`, call `GET /api/explain`, then press "Ask the Ghost" and confirm the "AI ghost" badge, a plausible answer and that no key appears in the page source or network tab. The documented request shape was checked against the AWS documentation but has not been run with a real token in this repository.
  - _Requirements: 2.1, 6.1–6.4_
- [ ] 11. Durable rate limit (stretch)
  - The in-memory limiter is per warm instance. Use a Netlify rate-limiting rule or a shared store if the site gets real traffic.
  - _Requirements: 2.3_
- [ ] 12. Browser check of the bubble (human)
  - Layout over the narrow-width page, Escape, focus after opening, reduced motion for the floating face, and a screen-reader announcement of the answer.
  - _Requirements: 7.2, 7.6_

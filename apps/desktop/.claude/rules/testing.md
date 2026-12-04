---
paths:
    - '**/__tests__/**'
    - '**/*.test.ts'
    - '**/*.test.mjs'
    - 'e2e/**'
    - 'scripts/smoke-packaged.mjs'
---

# Desktop tests

- Unit (`src/main/__tests__/*.test.ts`, Vitest, node): pure modules; security rules get a test per allowed and
  per refused case. Config tests read `electron-builder.yml` / `main.ts` so a weakening fails CI.
- Hook tests (`.claude/hooks/__tests__/*.test.mjs`): every guard rule has a block / ask / allow case.
- E2E (`e2e/*.spec.ts`, Playwright `_electron`): drives the unpacked app (`pnpm run build` + `pnpm run web:copy`
  first) with a fresh profile in `FATEBOARD_USER_DATA_DIR`; never the real profile. Do not open real external
  URLs in tests (use `http:` URLs, which the policy drops).
- Packaged app: Playwright cannot attach (fuses + debug-switch exit, on purpose); `scripts/smoke-packaged.mjs`
  checks fuses, launch and debug refusal from outside.
- Never `.skip` / `.only` / `@ts-ignore` to get green, never delete a test except with its feature, never relax
  an assertion on a security value.

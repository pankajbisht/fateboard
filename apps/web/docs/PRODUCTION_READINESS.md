# Production readiness — fateboard

**Review 2026-12-04** (skill `fate-readiness`, branch `feat/next-plan`: 43 commits ahead of `main`, 652 files,
+46k / −9.4k lines; 3 commits not pushed, no PR and no CI run yet; working tree clean after 778199d "add acting
clips and bake clips off the main thread"). Evidence produced in this run: lint + type-check + format, unit tests
with coverage, the production build and `bundle-report.mjs`, a full Playwright run on Chromium + Firefox (665 tests),
a dependency audit, code metrics, and the newest `main` pipeline read from the GitHub API.

**Update 2026-12-04, after CI:** the branch's first CI runs found BUG-305 (desktop audit, `tar`), BUG-306 (E2E build
folder), BUG-307 (MP4 export broken on Linux Firefox, also on the live site), BUG-308, BUG-309 and BUG-310 (test and
CI issues); all fixed or deferred, and PR #50's last runs were green (Web CI/CD: all 21 jobs incl. container image and
E2E on Chromium, Firefox and WebKit; Desktop CI: Linux, macOS, Windows). PR #50 was merged (`main` 51f95a2, 17:13 UTC).
`main`'s run for it failed one iPad WebKit test (BUG-311, a test-timing flake, fixed in PR #61), so
**the deploy was skipped**; its desktop macOS job never got a GitHub runner (capacity).

Earlier reviews, short: 2026-11-09 first pipeline red (missing `VITE_SITE_URL`, coverage gate BUG-153), fixed.
2026-11-11 storage review fixed BUG-152 to 158, 162, 173. 2026-11-13 no blocker. 2026-11-17 BUG-243 (unsaved style
changes lost on reload) found and fixed before deploy. 2026-11-25 monorepo restructure: deployable after its first
green CI run (it was: `main` 62b8714, 2026-11-28).

## Verdict: **`main` (`c42fb37`, PR #61) passed CI and is live (deployed 2026-12-04); the next deploy is the pro animation PR**

- **Live site** (`main` 62b8714, merge of PR #46, CI run 46171393330, 2026-11-28): all 17 jobs passed (static
  analysis, unit tests in 3 shards + coverage, web bundle, container image, E2E Chromium + Firefox in 3 shards each,
  E2E report, CI passed) and the GitHub Pages deploy succeeded. No new blocker found.
- **Merged `main`** (51f95a2 = PR #50: next-plan editor tools, i18n, desktop D0–D3, storage fixes, acting clips,
  the CI fixes above): every local gate and PR #50's CI were green, no High or Major bug is open. Not deployed yet:
  `main`'s run failed only BUG-311 (fixed in PR #61). Merging that PR (or re-running the failed job)
  gives `CI passed`, and the deploy job then publishes it. Note: BUG-307 (MP4 export on Linux Firefox) is live until
  then.

## Scorecard (2026-12-04)

| Area               | Status | Evidence |
| ------------------ | ------ | -------- |
| Core editing flows | ✅     | Full E2E, 665 tests (Chromium + Firefox, `--workers=2`, 20.1 min at load 12–18): 659 passed. The 6 failures were all Firefox (symmetry, text, text-tools: timeouts, one console-guard flake as BUG-205); those 3 specs rerun alone on Firefox: 13 / 13 passed. `e2e/acting.spec.ts` passed on both browsers. CI (PR #50, last run): E2E Chromium, Firefox and WebKit, 3 shards each, all green; `main`'s run: one iPad WebKit flake (BUG-311, fixed), one more passed on retry (BUG-312, open). |
| Data safety        | ⚠️     | Much better: BUG-174 (High, persistent storage) and BUG-187 (startup save race) fixed 2026-12-01; one editor tab saves at a time (f51cb39); an image that cannot load stays as a placeholder and template photos travel with the board (BUG-159, 2026-12-05). |
| Architecture       | ✅     | Guard tests green in the unit run (store keys, store API baseline with the new `placeActingClip`, storage boundary, file budget, guardrails). Clip slices load the scene code with `import()`, not statically. |
| Robustness         | ✅     | Error boundary with autosave download / reset; failed chunk loads land there. Clips now bake in a worker (`scene/clips/clips.worker.ts`), so a long clip no longer hangs the page. |
| Performance        | ⚠️     | Startup 136.4 KB gzip in 13 files (+3.1 KB since 11-25). Editor route +401.9 KB (own 75.8 KB) vs +336 KB on 11-25; the `store` chunk is 207.6 KB gzip own (631 kB raw); the build warns about chunks over 500 kB (`store`, `clips.worker` 462 kB raw). Growth over 43 commits, not attributed to one change (`main`'s build not compared). |
| Accessibility      | ⚠️     | axe specs pass on Chromium + Firefox in the run above; BUG-201 (dark-mode danger button contrast) still open (`known-bugs.spec`). |
| Browsers / devices | ✅     | Chromium, Firefox and WebKit (desktop + iPad emulation) in CI since PR #50; MP4 export fixed for Linux Firefox (BUG-307). Not tested on real iOS / Android devices. |
| Tests              | ✅     | 3728 unit tests (433 files) pass, 1 skipped; coverage 79.9 % lines / 78.4 % statements / 79.0 % functions / 69.8 % branches vs ratchet 54 / 52 / 54 / 45. |
| Code quality       | ✅     | Lint 0 errors, 1 warning = the ratchet (the `any` in `SliceCreator`); Prettier + type-check clean; metrics flag 46 of 154 hotspot files (size / `any`), none of them new. |
| Security           | ✅     | `pnpm audit --prod`: 0 vulnerabilities. CSP meta in every page (`script-src 'self'` + hash; the clip worker is same-origin); Google Fonts link and Google Analytics removed (fonts self-hosted). Accepted: BUG-161 (BUG-160 fixed 2026-12-05, Q13). Desktop CI's full audit (dev tools included) failed on 19 `tar` < 8 advisories in electron-builder / node-gyp, build-time only: ignored by exact ID until upstream moves to tar 8 (BUG-305); `pnpm run audit` in `apps/desktop` now passes (2 moderate `minimatch` left, below the gate). |
| Operations         | ⚠️     | Live: `main` 62b8714 (Pages deploy 2026-11-28). PR #50: CI green after 5 fix rounds (BUG-305…310), container image built in CI. `main` 51f95a2: Web CI/CD failed on BUG-311 → deploy skipped; Desktop CI's macOS job never got a runner (GitHub capacity; re-run). Rollback = revert the merge. No remote error reporting (owner: local log only). |
| Docs               | ⚠️     | Acting clips documented (COMBAT_PACK §10, STATE, COMPONENTS, DECISIONS, CHARACTER_STUDIO). New: BUG-304 (§10 names files that do not exist). |

## Before the next deploy (checklist)

1. Done: PR #50 merged after green CI (2026-12-04).
2. Done: PR #61 merged; `main`'s run 47393039532 passed (Quality, the 9 E2E shards, Web bundle, Container image)
   and deployed; live `/`, `/draw` 200 and an unknown page 404 (checked 2026-12-05). Still open: re-run Desktop CI's
   macOS job (run 47384620431, it never got a runner).
3. With `CI passed` on `main`, the deploy job publishes `apps/web/dist` to GitHub Pages. Rollback: revert the merge.
4. After the deploy: the deploy job's **live smoke test** must be green (routes 200, unknown page 404, every
   `/draw` JS / CSS file 200). Then by hand: open `/draw`, draw a shape, reload, check it is still there; open the
   Character Studio, Animate, place a walk clip and play it on the timeline.

Should fix soon (not blocking): the editor route weight (+66 KB gzip since 11-25, `store` chunk 208 KB
gzip; measured 2026-12-05, spread over many features, ranked cuts in PERFORMANCE_AUDIT P13 wait for an owner choice), BUG-302 / 303 (acting and fight clip details), BUG-312 (iPad flake).
Then BUG-201, BUG-304, BUG-305 (desktop `tar`, revisit when electron-builder moves to tar 8).

## Known limits (accepted, documented)

- **Share** is removed until there is a backend (decision Q6); Save Board (`.fateboard`) hands a board over.
- **Phones / tablets**: the full editor with touch gestures (2026-11-14); tested in Chromium emulation, not on devices.
- **TypeScript `any`**: 1 remains in app code (`SliceCreator`, decision Q10: 242 typed out 2026-11-30); the lint
  ratchet (`--max-warnings 1`) stops new ones. Tests and `src/types` may still use `any`.
- **BUG-136**: dev-only `minimatch` advisory, deferred until ESLint adopts the fixed major version.
- **Remote error reporting**: none (owner 2026-12-01: local only). Errors are kept in a local log (last 100, `lib/errorLog`) that users download from Settings > App and storage.
- **Opened outside files have size limits** (BUG-161; saved projects have none). Their image addresses are no longer trusted: only local images
  load (BUG-160 fixed 2026-12-05, Q13).
- **Storage can be cleared by the browser**: persistent storage is asked for (BUG-174), which a browser may refuse;
  Save Board is the backup.
- **opendb-store hides failures by design**: our adapter (`lib/storage/adapters/opendbIndexed.ts`) turns them back
  into errors, pinned by tests. A strict mode in opendb-store itself would make the adapter much simpler.
- **Coverage**: a few large feature modules are lightly unit-tested (patterns 7 %, shape slice 27 %); their user flows
  are covered by E2E.

## How to re-check

Ask Claude "can we deploy?" or run `/fate-readiness`: it runs everything below, reads the newest CI run and
answers in the same Deploy YES / NO format. By hand:

```
pnpm run check          # lint (ratchet) + type-check (incl. e2e) + format:check
pnpm run test:coverage  # unit tests + coverage ratchet
pnpm run e2e            # Playwright; E2E_FIREFOX=1 adds Firefox (pnpm exec playwright install chromium firefox)
pnpm run build          # needs VITE_SITE_URL in .env (see .env.example)
pnpm audit --prod
```

`e2e/known-bugs.spec.ts` holds BUG-200 and BUG-201 as `test.fail`; a new known bug gets one there, removed together with the fix.

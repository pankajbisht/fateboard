---
paths:
    - 'electron-builder.yml'
    - 'scripts/**'
    - 'package.json'
    - '../../.github/workflows/desktop-*.yml'
---

# Packaging, release and CI

Plan: ../web/docs/DESKTOP.md §9 (pipeline), §5.4 (supply chain), §11 (enterprise).

- Fuses in `electron-builder.yml` keep their secure values (config test + guard + packaged smoke check them).
- `files:` ships only `dist/` (no source maps), `renderer/` and `package.json`. Never web source.
- No `publish:` target and no `--publish always|onTag*` outside the D5 release workflow; signing secrets live only
  in the protected `release` environment (never in the repo, PR CI or `.env`).
- After a packaging change: `pnpm run package:dir` + `pnpm run smoke:packaged`. macOS unsigned builds need
  `resetAdHocDarwinSignature` (fuses change the binary); Linux CI needs the userns sysctl + `xvfb-run`.
- Versions exact; new install scripts reviewed (`pnpm install-scripts ls`); Electron upgrades via skill
  `desktop-electron-upgrade`.
- `scripts/copy-web.mjs` reads only the web **build output** (`apps/web/dist` or `FATEBOARD_WEB_DIST`).
- Desktop CI (`desktop-ci.yml`) stays separate from Web CI/CD and outside its required `CI passed` check until
  it is stable; third-party actions pinned by commit SHA.

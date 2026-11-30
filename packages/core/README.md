# @fateboard/core

Pure, framework-free Fateboard domain code, shared by the web app and later the desktop shell, the MCP server and
a backend. TypeScript source is shipped through `exports` (no build step): Vite, Vitest and `tsc` in the consumer
compile it like their own files.

## Modules

| Import                   | Source                       | What                                                                 |
| ------------------------ | ---------------------------- | -------------------------------------------------------------------- |
| `@fateboard/core/random` | `src/random/seededRandom.ts` | `seeded(seed)`: mulberry32 random numbers, same seed → same sequence |

## Use it

```jsonc
// consumer package.json
"dependencies": { "@fateboard/core": "workspace:*" }
```

```ts
import { seeded, type Rand } from '@fateboard/core/random';
```

Import a **subpath** (one per module); there is no root barrel, so a consumer only pulls in what it uses.

## Rules

- **Pure.** No React, Fabric, paper.js, zustand, DOM-only APIs, `node:*` or any app alias (`@/…`, `@store`, `@lib`, …),
  and no relative path out of `packages/core`. Two guards: `src/__tests__/purity.test.ts` (fails CI) and the
  `no-restricted-imports` rule in `eslint.config.js` (editor feedback). A third-party dependency is added to the
  test's `ALLOWED` list on purpose, with a reason in the PR.
- **Strict TypeScript** (`@fateboard/tsconfig/strict.json`, no DOM lib). Code moving in from `apps/web` (not strict
  yet) is made strict-clean as part of the move.
- **Tested here.** Each module has its tests next to it (`*.test.ts`); `pnpm --filter @fateboard/core test`.
- **Exact versions**, shared tools via `catalog:` (root `pnpm-workspace.yaml`).

## Adding a module

1. Move the files under `src/<module>/` (`git mv`, keeps history), with their tests.
2. Add `"./<module>": "./src/<module>/index.ts"` (or the single file) to `exports` in `package.json`.
3. Point the app's imports at `@fateboard/core/<module>` and delete the app copy.
4. `pnpm check` at the repo root.

## Next moves (planned)

`character`, `props` and `scene` from `apps/web/src`, without their Fabric edges (`character/board.ts`,
`scene/board.ts` and the tests that draw on a Fabric canvas stay in the web app). Order: **props first**
(`scene/render/renderProps.ts` depends on it), then character, then scene. Their test helpers (`@/test/contactSheet`,
`@/test/zipRead`) stay in the web app with the tests that use them.

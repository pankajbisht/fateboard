# @fateboard/tsconfig

Shared TypeScript compiler baselines. Each workspace package extends one and adds only what is its own
(target, lib, types, paths, include).

| File          | Use for                                                    | Adds                                                     |
| ------------- | ---------------------------------------------------------- | -------------------------------------------------------- |
| `base.json`   | code that is not strict yet (`apps/web` `tsconfig.app.json`) | ESM + bundler resolution, `noEmit`, safe-syntax checks |
| `strict.json` | everything else (`packages/*`, `apps/desktop`, web's Node config) | `base.json` + `strict`, no unused locals/parameters |

```jsonc
// tsconfig.json of a workspace package (add "@fateboard/tsconfig": "workspace:*" to devDependencies)
{ "extends": "@fateboard/tsconfig/strict.json", "compilerOptions": { "target": "ES2023", "lib": ["ES2023"] } }
```

A setting goes here only when every package that extends the file wants it. One package's preference stays in
that package's own tsconfig.

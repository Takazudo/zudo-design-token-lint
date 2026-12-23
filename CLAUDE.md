# CLAUDE.md

## Project

`@takazudo/zudo-design-token-lint` — a linter that enforces semantic design tokens instead of raw Tailwind numeric utilities.

**Hybrid repo:** the repository root is the npm package (primary, TypeScript + vitest); `doc/` is a separate pnpm workspace member hosting the zfb documentation site, deployed to Cloudflare Workers at `https://zudo-design-token-lint.zudolab.dev/`.

## Directory Layout

```
zudo-design-token-lint/
├── src/                          # Lint package source (TypeScript)
│   ├── cli.ts                    # CLI entry point (#!/usr/bin/env node)
│   ├── config.ts                 # Config loading and pattern compilation
│   ├── extractor.ts              # Class name extraction from source files
│   ├── rules.ts                  # Rule matching against compiled config
│   ├── linter.ts                 # Main linter combining extraction + rules
│   ├── index.ts                  # Public API exports
│   └── *.test.ts                 # Tests (colocated)
├── dist/                         # Build output
├── package.json                  # Lint package manifest (primary)
├── tsconfig.json                 # Lint package TS config
├── vitest.config.ts              # Vitest config
├── .design-token-lint.json       # Dogfooding config
├── .prettierrc                   # Prettier config
├── README.md                     # Lint package README
├── RELEASING.md                  # Canonical release procedure (Claude + Codex entry points)
├── AGENTS.md                     # Codex/agent pointer to CLAUDE.md + RELEASING.md
├── scripts/release/              # Release CLI + policy (cli.mjs, lib.mjs, registry.mjs) + tests
├── .agents/skills/               # Codex skills: l-make-release (symlink to .claude/), make-release (alias)
├── LICENSE
├── pnpm-workspace.yaml           # workspace: ["doc"]; allowBuilds, overrides, hoist/trust policy
├── mise.toml                     # Node.js + pnpm versions (single source of truth)
├── .npmrc                        # auth/registry settings (pnpm 12 ignores most other keys)
├── doc/                          # zfb doc host-app (workspace member)
│   ├── src/                      # Source
│   │   ├── content/              # docs/docs-ja + docs-v2.0/docs-v2.0-ja (archived version)
│   │   ├── components/           # zudo-react .tsx islands (playground.tsx)
│   │   ├── lib/                  # Browser-safe lint mirror + playground sample data
│   │   ├── styles/                # global.css (token overrides, brand typography)
│   │   └── chrome-bindings.tsx   # Host-callables binding for the <Playground> MDX tag
│   ├── pages/                    # Host-app routing layer (zfb entry points)
│   ├── brand/                    # Social-card SVG source + optional renderer
│   ├── scripts/                  # check-* / b4push / setup-doc-skill helper scripts
│   ├── public/                   # Static assets copied to dist
│   ├── zfb.config.ts             # zfb build config (theme, features, adapter, docSources)
│   ├── wrangler.toml             # Cloudflare Workers deploy config
│   ├── cloudflare.config.ts      # Local `zfb preview` (Workerd) config — zfb 10 adapter preview
│   ├── setup-preset.json         # zfb preset metadata
│   ├── tsconfig.json             # Doc site TS config
│   └── package.json              # Doc site package.json
└── .github/workflows/            # CI + doc-deploy + doc-preview + publish workflows
```

**Workspace policy:**

- `pnpm-workspace.yaml` (root only) holds `allowBuilds` (esbuild, sharp, workerd), `minimumReleaseAgeExclude` entries needed by zfb, dependency `overrides`, `publicHoistPattern`, and `trustPolicyExclude`. pnpm 12 reads those settings from this file.
- `.npmrc` at the workspace root is reserved for auth/registry settings.
- `docSources` in `doc/zfb.config.ts`'s `zudoDoc({...})` call uses the `claude-code` preset with `root: '../.claude'` — the repo root `.claude/` directory, one level above `doc/` — and `scanRoot: '..'` for CLAUDE.md discovery. Output lives under `/docs/claude/`.

## Tool versions

`mise.toml` is the single source of truth for Node.js and pnpm (`node` 26.15.1, `pnpm` 12.29.0). Install with `mise install`, then run the commands below. `package.json`'s `packageManager` field stays aligned with `mise.toml`. CI installs the same pins via `jdx/mise-action`. The lint-package CI matrix still exercises Node 20/22/24 for published-runtime compatibility; the doc site requires Node `>=26.15.0`.

## Commands (Root — Lint Package)

```bash
pnpm build          # Compile TypeScript to dist/ (tsc)
pnpm test           # Run tests (vitest run)
pnpm test:watch     # Watch mode
pnpm lint           # prettier --check . && mdx-formatter --check
pnpm lint:fix       # prettier --write . && mdx-formatter --write
pnpm format:md      # format repo .md/.mdx with @takazudo/mdx-formatter
pnpm format:md:check
```

## Commands (Doc Site)

Run from the repo root via workspace `--filter` shortcuts (the underlying `doc/` scripts are `zfb dev/build/preview/check`):

```bash
pnpm dev:doc        # zfb dev — start local dev server (port 4321)
pnpm build:doc      # zfb build — build static site
pnpm preview:doc    # package Cloudflare Build Output + zfb preview (Workerd, cloudflare.config.ts)
pnpm check:doc      # zfb check — type checking
```

Or run the same scripts directly from `doc/`: `pnpm dev`, `pnpm build`, `pnpm preview`, `pnpm check`.

## API Shapes (Important)

- `LintResult` is **flat**: `{ filePath, line, className, reason }` — NOT `{ filePath, violations: [...] }`
- `lintFile()` and `lintContent()` return `LintResult[]` (array, not single object)
- `Violation` is `{ className, reason, category? }` — `category` is OPTIONAL (present only when the matched rule came from a structured `prohibited` entry) — no `line` or `column`
- `checkClass()` returns `Violation | null` — not `undefined`
- `ExtractedClass` has `{ className, line }` — no `column`

Keep the public documentation (`doc/src/content/docs/reference/api/`, plus its `doc/src/content/docs-ja/reference/api/` mirror) in sync when changing these shapes.

## Deployment

The doc site is hosted on **Cloudflare Workers** (static assets) at base `/` — no subpath prefix (`zudoDoc({...})`'s `base` field in `doc/zfb.config.ts` defaults to `"/"`).

- **Live URL**: `https://zudo-design-token-lint.zudolab.dev/`
- **Production**: push to `main` → `doc-deploy.yml` → `wrangler deploy`
- **PR Preview**: PRs targeting `main` or any `base/**` sweep branch → `doc-preview.yml` → Workers preview deployment + check matrix (preview URL posted as a PR comment)

Required secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.

## CI & Publishing

Workflows in `.github/workflows/`:

- `ci.yml` — test + build + lint (npm package) on PR and push to `main`
- `doc-deploy.yml` — build doc site + `wrangler deploy` to Cloudflare Workers on push to `main`
- `doc-preview.yml` — build doc site + Workers preview deployment on PRs targeting `main` or `base/**`
- `publish.yml` — publish the npm package on an exact release tag (`vX.Y.Z` / `vX.Y.Z-next.N`) via npm OIDC trusted publishing (no npm token), then clean up a stale `next` and finalize the GitHub Release
- `release.yml` — manual, dry-run-by-default release initiation (admits, tags and dispatches `publish.yml`)

**Publishing**: follow [`RELEASING.md`](./RELEASING.md), the single canonical procedure for humans, Claude Code and Codex (`/l-make-release`, shared through a symlink in `.agents/skills/`). A release request runs to the verified publish without routine confirmations; `--confirm` stops once at the version proposal. Release logic is in `scripts/release/` (tests: `scripts/release/release.test.mjs`). No `NPM_TOKEN` is used; never add one.

## Dogfooding

`.design-token-lint.json` at root configures the linter's own `patterns`. The lint package's own `src/` is pure TypeScript with no JSX/Tailwind classes, so the config's `patterns` point at `doc/src/**` and `doc/pages/**` instead — the only Tailwind-classed UI code in this repo. Run `pnpm dlx @takazudo/zudo-design-token-lint` (after publish) or `node dist/cli.js` to lint.

## Commit Messages

Use conventional format: `feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`, `ci:`

## Subdirectory Rules

- **Writing or editing documentation?** Read `doc/src/content/CLAUDE.md`

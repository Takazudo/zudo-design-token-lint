# CLAUDE.md

## Project

`@takazudo/zudo-design-token-lint` — a linter that enforces semantic design tokens instead of raw Tailwind numeric utilities.

**Hybrid repo:** the repository root is the npm package (TypeScript + vitest, source in `src/`, tests colocated). `doc/` is a separate pnpm workspace member: the zfb documentation site at `https://zudo-design-token-lint.zudolab.dev/`. Doc-site rules are in `doc/CLAUDE.md`.

## Tool versions and pnpm policy

- `mise.toml` is the single source of truth for Node.js and pnpm; `package.json`'s `packageManager` stays aligned with it. The published package's `engines.node` floor follows the published zudo-front-builder (zfb) packages; the CI matrix tests that floor and the mise version.
- pnpm 12 reads `allowBuilds`, `overrides`, hoisting, trust and release-age policy only from the root `pnpm-workspace.yaml`, not from `package.json` or `.npmrc`. The root `.npmrc` is for auth/registry settings only.

## Commands (root)

```bash
pnpm build          # tsc → dist/
pnpm test           # builds first, then vitest run (all projects)
pnpm lint           # prettier --check . && mdx-formatter --check
pnpm lint:fix       # prettier --write . && mdx-formatter --write
bash scripts/check-pack.sh   # pack, install the tarball, smoke-test it
node dist/cli.js    # dogfood: lint doc/src and doc/pages with .design-token-lint.json
```

Doc site from the root: `pnpm dev:doc`, `pnpm build:doc`, `pnpm preview:doc`, `pnpm check:doc`. Why the test suites look the way they do: [`TESTING.md`](./TESTING.md).

## API Shapes (Important)

- `LintResult` is **flat**: `{ filePath, line, className, reason }` — NOT `{ filePath, violations: [...] }`
- `lintFile()` and `lintContent()` return `LintResult[]` (array, not single object)
- `Violation` is `{ className, reason, category? }` — `category` is OPTIONAL (present only when the matched rule came from a structured `prohibited` entry) — no `line` or `column`
- `checkClass()` returns `Violation | null` — not `undefined`
- `ExtractedClass` has `{ className, line }` — no `column`

Keep the public documentation (`doc/src/content/docs/reference/api/`, plus its `doc/src/content/docs-ja/reference/api/` mirror) and `README.md` in sync when changing the public API.

## Deployment and publishing

- Merging to `main` deploys the doc site to production (`doc-deploy.yml`). PRs get a Workers preview.
- Publish the npm package only through [`RELEASING.md`](./RELEASING.md) (`/l-make-release`). Publishing is npm OIDC trusted publishing; never add an `NPM_TOKEN`.

## Commit Messages

Use conventional format: `feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`, `ci:`

## Subdirectory Rules

- **Doc site code or config?** Read `doc/CLAUDE.md`
- **Writing or editing documentation?** Read `doc/src/content/CLAUDE.md`

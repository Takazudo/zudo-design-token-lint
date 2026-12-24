# CLAUDE.md — doc/

The zfb + zudo-doc documentation site, a pnpm workspace member of the root package. Node and pnpm come from the root `mise.toml`; run `pnpm install` from the repo root (one lockfile). Content-writing rules are in `src/content/CLAUDE.md`.

## Rules that are easy to get wrong

- **Scaffold drift.** Files that came from the `create-zudo-doc` templates must stay byte-identical to them unless listed, with a reason, in `.template-drift-allowlist` (`pnpm check:template-drift`). Prettier ignores those template files for that reason.
- **Pin parity.** The zfb packages move together as exact pins, and `@takazudo/zudo-doc`, `@takazudo/zudo-doc-history-server` and `create-zudo-doc` move together (`pnpm check:pin-parity`). Bump a family as one change, and update the matching `minimumReleaseAgeExclude` entries in the root `pnpm-workspace.yaml`.
- **Playground island.** Both doc-route stubs (`pages/docs/[[...slug]].tsx` and its `[locale]` variant) import `src/chrome-bindings.tsx` statically on purpose: an island reached only through the virtual chrome-bindings module never hydrates. Do not "simplify" that import away.
- **Claude section.** `docSources` publishes the repo's `.claude/` and every `CLAUDE.md` (this file included) under `/docs/claude/`. That output is gitignored and regenerated on every build; never commit it or copy it into a version snapshot.
- **Versions.** When to take a docs snapshot is explained in the `versions` comment in `zfb.config.ts`; do not edit the `docs-v*` snapshot directories for current changes.

## Checks

`pnpm b4push` runs the same sequence as the `doc-preview.yml` PR gate (format, template drift, pin parity, type check, zudo-wind audit, build, HTML validation, link check). Keep the script and the workflow in step when either changes.

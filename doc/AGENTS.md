# AGENTS.md — doc/

The zfb + zudo-doc documentation site, a pnpm workspace member of the root package. Node and pnpm come from the root `mise.toml`; run `pnpm install` from the repo root (one lockfile). Content-writing rules are in `src/content/AGENTS.md`.

## Rules that are easy to get wrong

- **Scaffold drift.** Files that came from the `create-zudo-doc` templates must stay byte-identical to them unless listed, with a reason, in `.template-drift-allowlist` (`pnpm check:template-drift`). Prettier ignores those template files for that reason.
- **Pin parity.** The zfb packages move together as exact pins, and `@takazudo/zudo-doc`, `@takazudo/zudo-doc-history-server` and `create-zudo-doc` move together (`pnpm check:pin-parity`). Bump a family as one change, and review the existing exact scaffold exception separately. Keep the 1440-minute policy and single scoped exclusion.
- **Playground island.** Both doc-route stubs (`pages/docs/[[...slug]].tsx` and its `[locale]` variant) import `src/chrome-bindings.tsx` statically on purpose: an island reached only through the virtual chrome-bindings module never hydrates. Do not "simplify" that import away.
- **Claude section.** `docSources` publishes only the curated public source in `public-guide/` under `/docs/claude/`. That output is gitignored and regenerated on every build; never commit it or copy it into a version snapshot.
- **Versions.** When to take a docs snapshot is explained in the `versions` comment in `zfb.config.ts`; do not edit the `docs-v*` snapshot directories for current changes.

## Checks

`pnpm b4push` runs the same sequence as the `doc-preview.yml` PR gate (format, template drift, pin parity, type check, zudo-wind audit, build, HTML validation, link check). Keep the script and the workflow in step when either changes.

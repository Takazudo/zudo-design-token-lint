# AGENTS.md

Repository instructions for coding agents (Codex, local or Cloud). The project overview, commands
and API-shape rules are in [`CLAUDE.md`](./CLAUDE.md), and doc-site rules in
[`doc/CLAUDE.md`](./doc/CLAUDE.md). They apply to every agent. Test strategy: [`TESTING.md`](./TESTING.md).

- Tool versions: `mise.toml` (Node.js + pnpm). Install with `mise install`, then
  `pnpm install --frozen-lockfile`. Checks: `pnpm test`, `pnpm lint`,
  `bash scripts/check-pack.sh`. Markdown/MDX formatting uses
  `@takazudo/mdx-formatter` (`pnpm format:md` / `pnpm format:md:check`).
- Releases: follow [`RELEASING.md`](./RELEASING.md) only. The repository skill
  `l-make-release` (`.agents/skills/l-make-release`, a symlink to the Claude Code skill) is its entry
  point. It releases without routine confirmations; `--confirm` stops once at the proposal. npm publishing is OIDC-only in
  `.github/workflows/publish.yml`. Never add npm tokens.
- Documentation edits: read `doc/src/content/CLAUDE.md` (bilingual EN/JA rule).

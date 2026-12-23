---
name: l-make-release
description: "Release the @takazudo/zudo-design-token-lint npm package by following the repository's canonical RELEASING.md: judge the version (stable by default, next is opt-in), write the bump and bilingual changelog, land it on main, wait for CI on that exact commit, start release.yml (dry run, then real), watch publish.yml publish through npm OIDC, and verify the result. Autonomous by default; --confirm stops once at the version proposal. Shared by Claude Code and Codex. Use for requests like 'make a release', 'cut a release', 'bump version', 'publish', or to resume a failed release of this package. Not for doc-site deploys, which happen on push to main."
user-invocable: true
argument-description: "Optional: major | minor | patch (direct stable), next | next major|minor|patch (opt-in prerelease), stable (promote a prerelease), or no argument (judged from the commits). Add --confirm to approve the proposal before anything changes. cancel: abort a not-yet-published release."
---

# l-make-release

**Read and follow `RELEASING.md` at the repository root** ([view on GitHub](https://github.com/Takazudo/zudo-design-token-lint/blob/main/RELEASING.md)). It is the only
release procedure, and it wins where this file differs. Claude Code and Codex share this file:
`.agents/skills/l-make-release` is a symlink to it.

## Arguments

- A level (`major`, `minor`, `patch`, `next [level]`, `stable`) → `plan --arg "<level>"` (Step 2).
- `--confirm` → add `--confirm` to that `plan` call.
- `cancel` → RELEASING.md "Cancelling".

## Autonomy

The invocation authorizes the whole release (RELEASING.md "Authority"). Print the proposal, then
act on the `decision=` line from `plan`:

- `proceed` or `resume`: continue to the end without asking about the version, the release PR, the
  tag, the dispatch or the publish.
- `confirm` (only with `--confirm`): wait for the user once, then continue as above.
- `hold`: ask the one question it names. Change nothing before the answer.

## Session notes

- **Probe, don't assume (Step 0).** `preflight` checks `gh` itself, but it cannot see GitHub MCP
  tools. If the session has them, make one read-only call (list `release.yml` runs) and pass the
  result as `--github-mcp yes|no`. `unknown` means unverified, not refused.
- An agent always starts the release through `release.yml` (Step 7b) and never pushes a tag. If no
  dispatch path works, report the exact missing capability or error and hand over the printed inputs.
- Track runs by exact run ID, never "the latest run".
- Never run `npm publish`, `npm dist-tag` or `gh release create`, and never add or ask for an npm
  token or PAT.
- Finish with the Step 8 report. A dry run, a skipped already-published run or a mocked test is not
  a publish.

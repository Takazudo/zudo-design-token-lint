---
name: l-release
description: Explicitly ship one reviewed round under RELEASING.md. Stable by default or next by request.
---

# l-release

Follow the root `RELEASING.md` in order, including frozen round admission, both audits,
destination ledger and sync. Only an explicit release request authorizes writes.
Route interrupted deliveries to l-release-recover with the original parameters.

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

---
name: l-deps-bump
description: Plan one combined advisory and first-party and third-party dependency update.
---

# l-deps-bump

Use the root resolver from l-zudo-bump once with `--composite --json` (forward filters and
`--dry-run`). It inventories once and includes the first-party plan. Do not separately invoke
the first-party resolver. Dry-run or planning means no files, installs, pins, copies or commits.
Use the shared l-zudo-bump review and verification procedure.

For each lock root collect baseline manager-native reports of published advisories
(`pnpm audit --json` here, `npm audit --json` only in independent npm projects).
Stop on unavailable or invalid reports. Reconcile remediation releases and transitive paths
with the proposed patch/minor plan. Check published fixes, notes, peer constraints and lock
resolutions. Escalate incompatible fixes and majors. No forced fixes, blanket overrides,
relaxed policies, suppressed advisories or npm installs in pnpm workspaces.

After approval use the same arguments with `--apply <plan-id>` for one verified manifest
pass. Reinstall and test each affected root once. Repeat native reports with `--reports`,
compare IDs, severities and paths against baseline and document remaining risks and blockers.

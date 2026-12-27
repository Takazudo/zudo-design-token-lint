---
name: l-release-audit
description: Read-only comparison of a release candidate with verified deliveries.
---

# l-release-audit

Do not modify files, publish, install, submit or dispatch. Accept a PR or SHA and intended scope.
Read RELEASING.md and verify repository, main base, frozen develop, final tree, last successful
production deploy and npm provenance for each relevant channel (include last stable for promotion).
Missing evidence is a blocker. Compare each delivered SHA directly to the candidate with
`git diff --stat`, `git diff` and `git log`. Inspect built or reviewed artifact evidence too.

Report included work and unauthorized extras. For each changed public export, CLI flag,
configuration default, rule, diagnostic, migration and dependency behavior, map file and test
evidence to README, API, guides, examples, playground, templates, local skills and package
changelog in both docs and docs-ja. Check version, channel, banner, derived output and links.
Give paths, gaps, suggested corrections, compatibility level and a reason for each irrelevant
surface and skipped destination. Repeat after edits and every head or base change, including bots.

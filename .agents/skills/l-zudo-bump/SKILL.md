---
name: l-zudo-bump
description: Plan or explicitly apply reviewed Takazudo package updates.
---

# l-zudo-bump

From the root use `node scripts/agent-workflows/resolve-bumps.mjs [all|exact-package ...] [--json] [--dry-run]`.
Use installed frozen workspace dependencies. If unavailable during dry-run stop without installing.
Default to planning. Only after explicit review apply the exact reviewed plan with
`--apply <plan-id>`. Dry-run always wins. For composite requests use l-deps-bump instead.

Read registry release notes and compare old and proposed package contents and public behavior.
Report skipped specs, stale labels, peer compatibility, catalogs, overrides and independent roots.
Ask before graduation or changing channel. Review ZUDO_DEPS_PINS.md, vendored or generated
assets, templates and sync sources even on no-op. Include the full zfb and zudo-doc families
(including create-zudo-doc), check parity, adapt affected consumers and regenerate derived assets
only after review. Keep the exact scaffold age exception under separate review.

On actual updates install once at each affected lock root with its pinned manager, verify frozen
install, diff the lock, run root AGENTS.md checks and doc/b4push (pnpm --dir doc b4push).
Record old/new versions, impact, reasons, checks and unresolved work. No release or auto-commit.

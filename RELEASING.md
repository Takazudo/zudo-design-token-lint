# Releasing `@takazudo/zudo-design-token-lint`

This is the **single canonical release procedure**, for a human, Claude Code and Codex, local or
Cloud. Read `.agents/skills/l-release/SKILL.md`. Both `l-make-release` and `make-release` forward all arguments.

The procedure needs nothing outside this repository: no personal/global skills, no fixed local
paths, no npm login, no npm token. Deterministic logic lives in `scripts/release/cli.mjs`
(tested in `scripts/release/release.test.mjs`). The rules that matter are enforced **inside GitHub
Actions** (`.github/workflows/publish.yml`, `.github/workflows/release.yml`), not just written down
here.

## Authority: autonomous by default, `--confirm` opt-in

Asking for a release (`/l-release`, or the same request in words) authorizes that one release
from version judgment to the verified npm publish and GitHub Release. Do not stop to ask about an
ordinary version, the release PR, the tag, the dispatch or the publish. Print the proposal so that it
can be seen, then go on.

`plan` (Step 2) makes the decision before anything is changed:

| `decision=` | Exit | When                                                                      | What to do                                                   |
| ----------- | ---- | ------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `proceed`   | 0    | an ordinary release                                                       | print the proposal and continue with Step 3                  |
| `resume`    | 0    | the bump is committed, untagged and the newest commit (Step 1)            | continue that release                                        |
| `confirm`   | 3    | `--confirm` was given and nothing is held                                 | show the proposal and wait for the user, once, then continue |
| `hold`      | 3    | a person has to decide first (reasons below), with or without `--confirm` | ask that one question; change nothing before the answer      |

`--confirm` stops only here: before the version bump, so before any commit, push, PR, tag or
dispatch. The answer authorizes everything after it. There is no second prompt.

| `decision_reason=`     | Why it holds                                                                                                                          | Resolved without asking by                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `major`                | the version would be a major that nobody asked for                                                                                    | `major`, `next major`, or `stable` / `next` on a major prerelease |
| `breaking-below-major` | the range has breaking commits, but the chosen version is not a major                                                                 | `major`                                                           |
| `unreleased-candidate` | an untagged bump has newer commits or a different level was asked for, or the proposed version already has a tag or `release/` branch | —                                                                 |
| `no-package-changes`   | nothing that npm consumers receive has changed (docs, tests, tooling or `devDependencies` only)                                       | an explicit level, such as `patch`                                |

The user's answer to a hold is also the confirmation, even with `--confirm`: apply it and continue. If
the answer changes the version, run `plan` again with that level and without `--confirm`. When the user
chooses a new version over an untagged bump, add `--supersede`; the other holds still apply.

After Step 2, only these stop the flow:

- a missing capability (Step 0);
- a local build or test failure (Step 4);
- CI failing on the release commit (Step 6);
- a refusal or failure in Actions (Steps 7 and 8).

Report the exact blocker. A tooling or documentation change is never a reason to cut a release.

- Never run `npm publish`, `npm dist-tag` or `gh release create` yourself. Publishing, dist-tag
  maintenance and the GitHub Release are done only by `publish.yml`.

## How publishing works

```
release commit on main ── CI green ──► tag v<version> ──► publish.yml
                                       (git push, or       admit:   exact tag grammar, tag == package.json,
                                        release.yml)                 commit on origin/main, CI push run green
                                                                     for that exact SHA (run id/attempt recorded),
                                                                     registry state absent | published | unknown
                                                            build:   install, test, check-pack, pnpm pack (no id-token)
                                                            publish: pinned npm 11.21.1 publishes the tarball via
                                                                     OIDC trusted publishing (id-token, no install)
                                                            cleanup: stable only: remove `next` iff strictly older
                                                            finalize: idempotent GitHub Release from the changelog
                                                            report:  partial-success summary
```

### Authentication (no tokens)

npm authenticates the `publish` and `cleanup` jobs by exchanging the job's GitHub OIDC token. This
is npm **trusted publishing**. No repository secret is used, and there is no fallback credential.
If trusted publishing is not configured, the job fails with an explicit `auth-failed` outcome.

- `pnpm publish` (pnpm 12.29.0) has no OIDC support of its own: it packs, then spawns `npm publish`.
  The workflow therefore packs with pnpm in the unprivileged build job and publishes the tarball
  with the pinned npm directly. That is the same npm path `pnpm publish` would have used, but the
  OIDC credential is never exposed to dependency install scripts.
- npm **11.21.1** is pinned (`NPM_CLI_VERSION` in `scripts/release/cli.mjs`):
  - `npm dist-tag` supports OIDC from 11.21.0;
  - its engines (`^20.17.0 || >=22.9.0`) accept the Node 24 the workflow uses;
  - `assert-runtime` also enforces trusted publishing's Node ≥ 22.14.0 minimum and prints both
    versions.
- The jobs run on GitHub-hosted runners only, because npm does not support self-hosted runners
  for this. Provenance comes from `--provenance`.

## Step 0 — Capability preflight (fresh checkout friendly)

```bash
git clone https://github.com/Takazudo/zudo-design-token-lint.git && cd zudo-design-token-lint
mise install && pnpm install --frozen-lockfile
node scripts/release/cli.mjs preflight [--github-mcp yes|no]
```

Preflight is read-only. It reports `yes` / `no` / `unknown` per capability **and per path**, because
a session may reach GitHub through the `gh` CLI, through GitHub MCP tools (agent tools such as
`run_workflow` and Actions run listing), or not at all:

- `gh` installed and authenticated; repo write; reading Actions runs (public reads work without a
  login);
- GitHub MCP dispatch + run reading. The CLI cannot see agent tools, so an agent first probes them
  with a **read-only** call (list `release.yml` runs) and passes the result as `--github-mcp yes|no`;
- git read access and branch push (dry-run only);
- being on `main` with a clean tree.

It prints `initiation=` and `monitoring=` as `gh`, `gh-unverified` (logged in, write not reported:
a dry-run dispatch proves it), `github-mcp`, `probe-github-mcp` or `manual`. A
successful clone does **not** imply push, tag or dispatch rights.

| Capability                               | Use                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------- |
| push to `main`                           | PR integration (Step 5b)                                             |
| push branches / open PRs, no `main` push | PR integration (Step 5b)                                            |
| `release.yml` dispatch (gh or MCP)       | `release.yml` initiation (Step 7b), the default for agents          |
| none of the above                        | prepare the PR / proposal; the owner dispatches from the Actions UI |
| local human with tag push                | Step 7a is also allowed                                             |

Agent and Cloud sessions **never push tags**: `release.yml` creates the tag. Never add a personal
access token, and never bypass branch or tag protection to make a step work. If a capability is
missing, stop at that step and report exactly which one, with the manual alternative. `unknown` or
`gh-unverified` is not a refusal: try the next read-only or dry-run step to find out. A repeated
owner check or a specially prepared environment is not part of a release.

## Step 1 — Resume detection

```bash
git fetch origin --tags               # in a shallow clone (Cloud): git fetch --unshallow --tags origin
CUR=$(node -p "require('./package.json').version")
git ls-remote origin "refs/tags/v$CUR" 'refs/heads/release/v*'
```

Work from an up-to-date `main`. `plan` refuses a shallow, stale or tagless checkout, because it could
miss commits, and a checkout with unmerged commits, because they would be released with the bump.

- **Dirty tree** → stop. Ask the user to commit, stash or discard first.
- **Tag `v$CUR` exists** → continue to Step 2 for a new version. To finish an interrupted publish of
  `v$CUR` instead (`registry-state` says `absent`), use [Recovery](#recovery).
- **No tag** → the bump is already committed. `plan` finds the commit:
  - nothing after it → `decision=resume`: continue at Step 5 if it is not on `main` yet, otherwise
    select the candidate (end of Step 5) and go to Step 6;
  - newer commits on top → `decision=hold`: release that exact commit (`candidate --sha <sha>`), or
    cut a fresh version that includes them (`plan --supersede`).
- **An open `release/v<version>` PR from an interrupted run** → if `main` has not moved since it was
  opened, continue it at Step 5b. Otherwise it is an `unreleased-candidate` hold.
- **Published on npm but no GitHub Release** (check with
  `node scripts/release/cli.mjs registry-state --version "$CUR"` plus `gh release view "v$CUR"`, or
  the Releases page) → this is not a new release. Use [Recovery](#recovery).
- `node scripts/release/cli.mjs candidate` summarizes all of this read-only: it reports `new` or
  `resume`, the SHA, the registry state and CI.

### Freeze one round after resume checks

Check open and merged PRs, branches, tags, runs, releases, registry and sync state first.
Resume any incomplete round via l-release-recover. Record a ledger on the release PR
(with a local draft until created) keyed by repository and destination. Include authorization,
scope, last verified delivery SHA for each channel and docs, frozen main M and develop D,
included commits, checks, approvals, run IDs and attempts, version and individual outcomes.
Do not start another round while any destination overlaps.

For a new round fetch both refs and tags explicitly. Show `git log "$M..$D"` and diff per
destination. Stop on out-of-scope work, conflicts, absent develop or uncertain prior delivery.
In a disposable local branch from M merge **only** D with `git merge --no-ff --no-edit "$D"`.
This is local proposal preparation only, before any shared changes or edits. Keep later commits
out. Run l-release-audit. If no package impact, record npm skipped with reason, omit version,
tag and publish steps. Docs production runs automatically on **every** main push, including
sync-independent changes. If no destination needs delivery, stop.

For a package proposal on this merge append `--develop "$D"` to every Step 2 plan (Git 2.38+).
It verifies both parents, exact merge tree and develop ancestry. Keep the ordinary main plan
for resume detection. Judge combined compatibility against the actual last verified delivery.
Hold on discrepancies. If main has a verified untagged bump, default to resume or hold.
Only after the owner explicitly selects a new version over that exact bump and the prior
ledger is reconciled, pass `plan --develop "$D" --supersede`. Never infer supersede from
a new round request. Require the same current version at main and the merge, verified
bump ancestry, no prior submission, absent registry version and tag. Other holds still apply.
For docs-only work show the scope proposal and honor `--confirm` before claiming.

### Durable claim before the PR

After the decision and before edits, create a unique ledger commit C with M as sole parent
and M's unchanged tree (GitHub Git data API). Record a fresh round UUID, authenticated owner
login, repository, M, D, destination set, last deliveries, version/channel or skip reasons and
authorization reference in its message. Use only public-safe evidence. Create
`refs/heads/release/active` at C with POST git/refs, never update it. A local draft or an
unreferenced commit is no claim. One writer wins. On conflict or ambiguous response, read the
remote ref and ledger, join matching work read-only or stop. Never submit again.

Verify creator identity against authenticated repository activity and the owner's authorization,
never just commit text. Keep C immutable and separate from the release branch. Include C, M and D
in the PR and retain C in every recovery record. Recheck the exact ref, owner, destination set
and run evidence before each write. A short writer lock ending never releases this durable claim.
Only the verified owner may retire the unchanged claim after completion or verified cancellation.

## Step 2 — Propose the version and decide (non-mutating)

```bash
node scripts/release/cli.mjs plan                 # no argument: commit-judged, stable
node scripts/release/cli.mjs plan --arg "next"    # or: major | minor | patch | next [level] | stable
node scripts/release/cli.mjs plan --confirm       # any of the above: stop once for approval
```

The helper does the following:

- reads the last tags;
- reads **full commit bodies**, so a `BREAKING CHANGE:` footer counts;
- categorizes the commits;
- computes the version under the policy below;
- checks that it is strictly greater than the current version;
- reads the remote tags, `main` and `release/` branch (it changes nothing);
- prints the proposal and `decision=`.

Print the proposal for the user and follow the decision as described in
[Authority](#authority-autonomous-by-default---confirm-opt-in). `--json` prints the same as JSON.

**Stable-by-default:**

- No argument: breaking → major, `feat:` → minor, otherwise patch, landing a clean `X.Y.Z` on
  `latest`.
- `next` is the explicit opt-in prerelease channel.

| Argument                 | From stable `1.1.0`                              | From prerelease `1.1.0-next.3` (last stable `v1.0.0`)          |
| ------------------------ | ------------------------------------------------ | -------------------------------------------------------------- |
| _(none)_                 | `1.1.1` / `1.2.0` (feat) / `2.0.0` (break)       | `1.1.0`, escalated if commits since `v1.0.0` need it (`2.0.0`) |
| `major` `minor` `patch`  | `2.0.0` / `1.2.0` / `1.1.1` → `latest`           | `2.0.0` / `1.2.0` / `1.1.1` → `latest`                         |
| `next`                   | judged level `-next.1` (start)                   | `1.1.0-next.4` (continue)                                      |
| `next major/minor/patch` | `2.0.0-next.1` / `1.2.0-next.1` / `1.1.1-next.1` | same (restart)                                                 |
| `stable`                 | **error** (already stable)                       | `1.1.0` (literal strip)                                        |

The base tag is the last **stable** tag when a prerelease becomes a stable version, so the proposal
and changelog cover everything since then. For everything else it is the newest allowed tag.

## Step 3 — Bump + bilingual changelog

1. Set `version` in the root `package.json`. The doc workspace is never published to npm.
2. Read `doc/src/content/AGENTS.md`, then write both of these, matching the newest existing pair:
   - `doc/src/content/docs/changelog/v<version>.mdx` (EN)
   - `doc/src/content/docs-ja/changelog/v<version>.mdx` (JA)

   Frontmatter: `title: v<version>`, `description`, `category: changelog`, and
   `sidebar_position` = (lowest existing) − 1. Entries are `- text (shorthash)`. JA translates the
   prose and keeps code, identifiers, `sidebar_position` and `category` identical. **The EN body is
   the GitHub Release text** (`release-notes` extracts it), so write it for that audience.

3. Retire the outgoing snapshot banner. `doc/zfb.config.ts` `versions[]` entries carry
   `banner: false` only while their label is the latest release. Find them with
   `grep -nE '^[[:space:]]*banner: false' doc/zfb.config.ts`, set each to `'unmaintained'` and delete
   its "FLIP TO 'unmaintained'" comment. Afterwards `grep -cE ...` must print `0`.

   Creating a **new** snapshot is a separate judgement call; see the comment block in
   `doc/zfb.config.ts`.

## Step 4 — Local verification

```bash
pnpm test && pnpm lint && bash scripts/check-pack.sh && pnpm build:doc
node scripts/release/cli.mjs release-notes --version <version>   # must print the EN body
```

If anything fails, stop. Keep the claim for recovery and record the failure.

## Step 5 — Integrate the release commit into `main`

One atomic commit: `chore(release): bump to v<version>` containing `package.json`, both changelog
files, and `doc/zfb.config.ts` if Step 3.3 changed it.

Repair missing README, guides, examples and bilingual notes on the temporary branch.
Regenerate derived output and run root and doc gates. Re-audit the final diff and artifact.
For a site-only round use a unique release branch and omit the bump commit.

- **5b. PR:** push the prepared branch as `release/v<version>` for npm, open a PR to
  `main` and use a regular merge only under the original authorization. Require current
  review and protections plus green test-and-build (24.x), test-and-build (26.x),
  Template Drift Check, Pin Parity Check, Format Check, Type Check, Build Site,
  HTML validate, Build Doc History and Preview Deploy. No skipped or missing results.
  Re-read the PR, exact head, base M and approvals immediately before merge. Any change
  including bot commits invalidates evidence. Repeat scope, audit, approval and tests.
  Verify the accepted merge SHA and both parents. Follow delivery verification below
  for every round, even if npm was skipped.

For site-only work go directly to Complete delivery and sync. For npm fix the candidate: the exact commit that will be released.

```bash
node scripts/release/cli.mjs candidate --sha "$ACCEPTED_MERGE_SHA"      # read-only; git + public registry, gh optional
```

`candidate` fetches `origin/main` and picks its **head** as the fixed candidate SHA. The one
exception is a resume: if the head's version is already tagged but not yet on npm, it selects the
tag's original SHA. If that version is already published, it stops and says so (bump first); to
resume only provenance and GitHub Release finalization, pass that SHA with `--sha`. It checks:

- `package.json` at that commit has the exact version, and its changelog exists;
- the remote tag `v<version>`: absent → mode `new`; at the same commit → mode `resume` (the
  original SHA is kept); at another commit → refused, because a release tag is never moved;
- the registry state: `unknown` is refused; `published` without a tag is refused;
- CI for that commit when `gh` can read runs (`ci_status=admitted|pending|missing`; red is refused).
  Without `gh` it says `unchecked`: read the `ci.yml` push run for the SHA with GitHub MCP or the
  Actions UI. `release.yml` enforces CI either way.

It prints the `release.yml` inputs as JSON, including a fresh `request_id`. **From here on the SHA is
fixed.** If `main` moves on later, nothing replaces it silently: `release.yml` warns that the
candidate is behind `main` and still releases exactly the candidate. To ship the newer commits
instead, go back to Step 2 for a new version. `--sha <sha>` selects an explicit candidate; it is
kept as given and warned about if it is not the head.

## Step 6 — Wait for CI on that exact commit

```bash
RUN=$(gh run list --workflow ci.yml --event push --commit "$SHA" --json databaseId -q '.[0].databaseId')
gh run watch "$RUN" --exit-status
```

`SHA` is the `candidate_sha` from Step 5. Without `gh`, list `ci.yml` runs with GitHub MCP (event
`push`, branch `main`) and pick the one whose `head_sha` equals `SHA`, then read it by its id. Use the
run for **this SHA**, never "the latest run". If it is empty, wait and retry.

If CI fails, fix it, land the fix (5a/5b), select the candidate again, and wait again. `ci.yml` never cancels
push runs on `main`, so every `main` commit gets its own verdict. Admission uses the **newest** CI
push run for the commit: an older green run does not outvote a newer red one.

`publish.yml` independently refuses any commit without a successful CI push run for its exact
SHA. It waits up to 30 minutes for one that is in progress.

## Step 7 — Initiate (the irreversible boundary)

Choose by capability. Both paths end in the same `publish.yml` admission.

**7a. Tag push (local human only):**

```bash
git tag "v<version>" "$SHA" && git push origin "v<version>"
PUBLISH_RUN=$(gh run list --workflow publish.yml --event push --commit "$SHA" \
  --json databaseId,headBranch -q '[.[] | select(.headBranch=="v<version>")][0].databaseId')
```

**7b. Hosted initiation via `release.yml`** (the default for agents and Cloud). Dispatch on ref
`main` with the inputs `candidate` printed: `version`, `sha`, `dry_run`, `request_id`. Always a dry
run first; it performs every admission check and mutates nothing. Then the same inputs with
`dry_run=false` and a new `request_id`.

- **gh:**

  ```bash
  gh api -X POST repos/Takazudo/zudo-design-token-lint/actions/workflows/release.yml/dispatches \
    -f ref=main -f 'inputs[version]=<version>' -f "inputs[sha]=$SHA" -f 'inputs[dry_run]=true' \
    -f 'inputs[request_id]=<request_id>' -F return_run_details=true   # prints workflow_run_id
  ```

- **GitHub MCP:** `run_workflow` with owner `Takazudo`, repo `zudo-design-token-lint`, workflow
  `release.yml`, ref `main`, inputs `{"version": "<version>", "sha": "<sha>", "dry_run": "true",
"request_id": "<request_id>"}`.

- **Manual (no dispatch capability):** the owner opens Actions → "Start release" → "Run workflow"
  on `main` and enters the same inputs. The session hands off and stops; it does not ask for a
  token.

**Exact run tracking.** The run title is `Start release v<version> (dry run) [<request_id>]`. Find
the `release.yml` `workflow_dispatch` run whose title contains `[<request_id>]`. Exactly one must
match; never use "the latest run". The `start` job dispatches `publish.yml` with request id
`<release run id>-<attempt>`, prints `publish_run_id`, and the publish run's title carries that id
in brackets.

What the `start` job does, re-admitting first because state may have changed since the dry run:

| Remote tag `v<version>` | Mode     | Action                                                                                                   |
| ----------------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| absent                  | `new`    | creates the tag at the fixed SHA through the API, then dispatches `publish.yml`                          |
| at the same SHA         | `resume` | keeps it (no new tag) and dispatches `publish.yml`; an existing npm publication must match by provenance |
| at another SHA          | refused  | `tag-moved`; resume with the tag's SHA or cut a new version                                              |

A tag created with `GITHUB_TOKEN` does not trigger workflows, so the explicit dispatch is required.
A re-sent start is safe: a tag that appears at the same SHA in the meantime counts as `exists`.

**When tag creation or dispatch is refused** (for example HTTP 403), the job fails before anything
is published. Its summary lists the HTTP status, message, `documentation_url`, request id,
`X-Accepted-GitHub-Permissions`, the candidate SHA, the control SHA (`github.workflow_sha`, the
commit `release.yml` ran from) and the `.github/workflows/` files that differ between the two.
These are observations, not a diagnosis. In zudo-design-token-panel a 403 on an older candidate
coincided with workflow-file differences, but that link is a **hypothesis**, not documented GitHub
behaviour. Do not add a PAT and do not bypass protection: report the fields. If the tag was created
and only the dispatch failed, resume with the same `version` and `sha`.

## Step 8 — Watch the publish run and report

```bash
gh run watch "$PUBLISH_RUN" --exit-status
gh run view "$PUBLISH_RUN"           # the "Release report" job summary has the full table
npm view @takazudo/zudo-design-token-lint dist-tags --json
```

Without `gh`, read the same run by its exact id with GitHub MCP (run, then its jobs) and the
registry with `node scripts/release/cli.mjs registry-state --version <version>`.

Report each of these:

- the `release.yml` run ID (dry run and start), and the publish run ID and attempt;
- the admitted commit;
- the CI run ID and attempt it was admitted on;
- the npm publish outcome. `published now via OIDC` is fresh trusted-publishing evidence;
  `skipped: already on npm` is **not**;
- the stale-`next` cleanup outcome;
- the GitHub Release outcome;
- `https://www.npmjs.com/package/@takazudo/zudo-design-token-lint`.

### Complete delivery and sync

Confirm the production Deploy docs run for the accepted SHA, smoke changed EN/JA paths and
links on the production site and record results. For npm verify exact version and workflow
provenance, Git tag SHA, latest and next after cleanup, and matching GitHub Release.
Record each success or unresolved step separately. Never roll back another destination.
Once verified, fetch current develop and main again. Open a history-preserving sync PR from
main into develop, preserving concurrent work. Require current review and green PR checks
and verify ancestry after normal merge. Sync never publishes. Record completion in the ledger.

## Dist-tag policy

- Stable `X.Y.Z` publishes to `latest`. Prereleases (`-next.N`, `-beta.N`, `-rc.N`) publish to
  `next`.
- Publishing to `latest` never advances `next` to the stable version.
- After a stable publish, the `cleanup` job removes `next` **only** when `next` is strictly older
  than the stable version. It rereads `next` immediately before deleting. The publish and cleanup
  jobs share the job-level, non-cancelling `npm-registry-mutation` concurrency group, so a
  concurrent prerelease publish cannot interleave. GitHub keeps at most one _pending_ job per
  group: if three runs overlap, the middle run's pending job is cancelled. Nothing wrong is
  mutated, and the run shows `cancelled`; re-dispatch it. The outcome is always reported:

  | Outcome                                          | Meaning                                       |
  | ------------------------------------------------ | --------------------------------------------- |
  | `removed`                                        | stale `next` deleted                          |
  | `noop-absent`                                    | no `next` tag                                 |
  | `noop-not-stale`                                 | `next` is equal or newer                      |
  | `skipped-changed`                                | `next` moved between the read and the recheck |
  | `error-query` `error-remove` `error-unconfirmed` | warning; the publish still succeeded          |

- A cleanup error never turns a successful publish into a failed one. To remediate, re-dispatch
  `publish.yml` on the tag. It skips the publish, then re-runs cleanup and finalization.
- **Stale attempts cannot regress tags.** A version that is not newer than the channel's current
  tag is refused, and so is a prerelease that is not newer than `latest`.

## Recovery

Start a **fresh** run on the tag: `gh workflow run publish.yml --ref v<version>`, GitHub MCP
`run_workflow` (workflow `publish.yml`, ref `v<version>`), or `release.yml` with the tag's own SHA
(resume mode). "Re-run all jobs"
on the old run is equivalent, but do **not** use "Re-run failed jobs": that reuses the old admission
outputs, so it cannot notice that npm already has the version. Before retrying an absent version require positive evidence the prior run never submitted. Otherwise park and reconcile registry visibility.

| Registry state of `<version>`               | What the run does                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------- |
| `absent`                                    | builds and publishes from the **tag's exact commit**, then cleanup and finalize       |
| `published`, provenance commit = tag commit | skips publish (reported as _not_ fresh OIDC evidence), resumes cleanup and finalize   |
| `published` from another commit             | refuses (`conflicting-publication`)                                                   |
| `unknown` (registry errors)                 | fails after bounded retries and keeps the original errors. It never guesses `absent`. |

- **GitHub Release failed after npm succeeded:** re-dispatch. Finalization is idempotent:
  - it creates the Release if it is missing;
  - it keeps a Release that matches;
  - it publishes a matching draft;
  - it refuses (`release-conflict`) to overwrite a different title, body or prerelease flag.

  Never bump, retag or republish just because of metadata.

- **Publish failed and a code change is needed:** the tag's version was never published. Cut a
  **new** version. Do not move a pushed tag.
- **"cannot publish over previously published version" right after another run published:** the
  registry CDN can briefly answer 404 for a version that has just been published, so admission
  saw `absent`. This failure is safe, because nothing is overwritten. Verify matching publication first, then re-dispatch so the new run
  takes the `published` path.
- **npm accepted the publish but a later publish-job step failed** (for example the visibility
  check timed out): the report says "published now via OIDC, but a later publish-job step failed".
  Cleanup and finalize still run. If they did not, re-dispatch.
- **Finalizing an older stable** never takes the "Latest" badge from a newer GitHub Release.
- **`auth-failed`:** trusted publishing is misconfigured. Fix it on npmjs.com (see below) and
  re-dispatch. Do not add a token.

## Cancelling

Use the claim checks in `scripts/agent-workflows/round.mjs` (claimDecision). Re-read the remote
claim immediately before retiring it. Stop on missing evidence, ownership ambiguity or a different
commit, even at the same M. Never take over a claim based on age.

- **Abandoned before a PR or cancelled before merge.** Verify the original owner, immutable C
  and explicit owner instruction naming C to resume or cancel. Check all open and closed PRs,
  release branches, main ancestry, runs and attempts, tag, registry and provenance. Require unchanged
  M, no active writer, pending run or open PR, no merge, absent tag and version and positive
  no-submit evidence. If a PR exists, coordinate with its owner first. For resume reuse C, M, D,
  permissions and destinations. For cancellation retain the ledger and decision in the tracking
  record before the owner removes only the unchanged active ref. Preserve unrelated work.
- **After merging to main**, even before Step 7, production docs deploy automatically. Treat docs
  as potentially live. Reconcile exact accepted SHA, Deploy docs run, production smoke and sync.
  Park failed or unknown results. Never undo main directly. Use a reviewed corrective PR if needed
  and verify its own production run. Separately reconcile npm, tag and metadata. If npm was never
  submitted record the owner-approved skip with evidence. Keep C until all destinations and sync
  are verified. Never delete remote tags. Retraction (`npm deprecate`) is the owner's decision.

## npm trusted publisher (owner settings)

On npmjs.com, open `@takazudo/zudo-design-token-lint` → Settings → Trusted publishing → GitHub
Actions and enter:

| Field                | Value                                          |
| -------------------- | ---------------------------------------------- |
| Organization or user | `Takazudo`                                     |
| Repository           | `zudo-design-token-lint`                       |
| Workflow filename    | `publish.yml`                                  |
| Environment          | _(empty — the jobs use no environment)_        |
| Permissions          | **direct publishing** + **Allow npm dist-tag** |

Publishing access is "Require two-factor authentication and disallow bypass 2fa tokens". Both
settings were confirmed on 2026-12-23, and fresh OIDC publishes have succeeded since v2.1.3. The
repository has no `NPM_TOKEN` secret. This is one-time setup: a release does not re-check or change
it. If the publisher ever has to be created again, do it right before a real release, because npm
expires a new configuration that has not published within 2 days.

Dist-tag permission is configured but not yet proven: every cleanup so far was a no-op. The first
stable release that finds a stale `next` proves it when cleanup reports `removed`. Record that run on
issue #227. Do not create a prerelease just for this.

## Cloud sessions (Claude Code / Codex)

Any session that has this repository through the product's normal GitHub connection will do. There is
no dedicated release environment and no acceptance run before a release. What it needs:

- the Node.js and pnpm versions from `mise.toml`. The package checks also pass on Node 24, but
  `pnpm build:doc` needs Node 26.15 or newer;
- internet access to `registry.npmjs.org`, `github.com` and `api.github.com`;
- full history and tags. Cloud checkouts are often shallow (Step 1).

Run preflight (Step 0). Depending on the product, the session reaches GitHub through `gh` or through
GitHub MCP tools: it reads runs and dispatches `release.yml` with them (Step 7b), and integrates the
release commit through a PR (Step 5b). It never pushes a tag. Without dispatch tools it prepares
everything up to the printed `candidate` inputs and hands the dispatch to the owner.

A mocked or dry-run success is not a publish. Only a `publish.yml` report row "published now via
OIDC" is evidence that a release went out.

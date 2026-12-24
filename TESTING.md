# Testing Strategy

Why the suites are shaped the way they are. What each test covers is in the test files; the
commands are in `CLAUDE.md`. The vocabulary (levels, tiers T0–T4, archetypes) comes from
[zudo-test-wisdom](https://github.com/Takazudo/zudo-test-wisdom).

## Root package — npm library / CLI

Correctness is input → output (lint results), plus proof that the published tarball installs and
runs. `pnpm test` runs every vitest project in `vitest.config.ts`; `pnpm vitest run --project unit`
is the fast inner loop that needs no fresh `dist/`.

- **Unit tests** (`src/*.test.ts`, T0/T1) call the engine and `runMain()` in-process.
- **Golden output** (`src/golden.test.ts`) diffs the whole `LintResult[]` for
  `test/fixtures/sample-project/` against `test/fixtures/expected.json`. It is the regression net for
  rules interacting through one config. Regenerate it only for an intended output change
  (`pnpm golden:update`), never to make a failure go away.
- **Subprocess CLI tests** (`src/cli-subprocess.test.ts`) spawn the compiled `dist/cli.js`. They
  exist because the shebang, `process.exit`, argv and `isMainModule()` detection are invisible to
  in-process tests, and that plumbing has broken silently before under pnpm's `.bin` symlinks (see
  the realpath comment in `src/cli.ts`). `pretest` builds first so `dist/` is fresh.
- **Release tooling tests** (`scripts/release/release.test.mjs`) cover the version policy and
  registry decisions that `RELEASING.md` relies on, without touching npm.

### Pack check (T1 and release gate)

The artifact that ships is not the source tree. `scripts/check-pack.sh` packs the package, installs
the tarball into a scratch project like a consumer would, and asserts `--version`, a violation exit
code and the ESM export. It runs in `ci.yml` on every PR and in `publish.yml` before publishing, so a
`files`/`bin`/`exports` regression is caught before it reaches npm.

### Scheduled registry smoke (T3)

Other projects consume the package by pin, and a lockfile-pinned PR gate cannot see what changed on
the registry. `registry-smoke.yml` runs weekly, installs `@latest` (and `@next` when it exists)
fresh from npm and repeats the version and exit-code assertions. It deliberately does not check out
the repository: it tests what is live, not what is on `main`.

### Dogfooding (T1)

`ci.yml` runs the built CLI on this repo's own Tailwind code (`doc/src`, `doc/pages`, configured in
`.design-token-lint.json`) on one matrix leg, so the site that demonstrates the linter also obeys it.

### Not done, on purpose

No T2/T4 lanes: nothing here is heavy enough to need them.

## `doc/` — SSG docs site

The site is mostly prose, so the dangerous failures are a broken build, invalid HTML and rotted
links. `doc-preview.yml` is the enforced PR gate; `doc/scripts/run-b4push.sh` is the same sequence as
a local lane and the two are kept step-for-step in sync. Beyond the generic build + HTML validation +
link check, the gate adds checks specific to the zfb/zudo-doc toolchain: template drift against the
`create-zudo-doc` scaffold, pin parity across the zfb/zudo-doc family (a half-bumped family breaks
the build or local `zfb dev`/`preview` in ways that are hard to trace), and a zudo-wind audit that fails on error-level
utility diagnostics. The full link crawl runs on every PR because the site is small enough for it to
stay fast.

The Playground page is the site's one interactive island. It imports the package's own engine from
`src/core/`, which must stay free of Node APIs (anything that touches the file system lives outside
`src/core/`). Because it is the same code, there is no separate parity test; `src/core-browser-safe.test.ts`
fails if a `src/core/` module imports anything but its siblings, and the engine itself is covered by
the root suites.

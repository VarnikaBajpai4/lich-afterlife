# Implementation Plan: afterlife-core

## Overview

The work adds a root `package.json`, `lich.ref`, a shared helper module, two scripts, two workflows and one end-to-end test with a committed fixture. Every name, path and format rule comes from `@lich/core`, loaded from the Lich checkout at `../lich` (or `LICH_DIR`). Nothing in `../lich` changes.

Rules for every task:

- Code is plain ES modules (`.mjs`) for Node 22.12 or newer, using only `node:` built-ins. No npm dependencies.
- Scripts treat the current working directory as the repo root.
- Between milestones, check your own `.mjs` files with `node --check <file>`. Do not write unit tests or property tests. Do not run `npm test` before task 6.
- If Core is not built, build it once in `../lich` with `npx tsc -b packages/core/tsconfig.build.json`. This writes only build output and edits no tracked file.
- Commit only the files your task owns, adding them by name. The subject is imperative and under 60 characters. Add no AI credit line and no co-author trailer. Then run `git push -u origin p2/afterlife-core`. Open no pull request. If git reports an `index.lock` because a parallel task is committing, wait a few seconds and retry.
- Text is British English with no em dashes.

Core facts: `CATALOGUE_ENTRY_FORMAT_VERSION` and `CATALOGUE_INDEX_FORMAT_VERSION` are both 1, and `revivalName("fake-pkg")` is `@lich-afterlife/fake-pkg`. Each validator returns `{ valid, errors: [{ pointer, message }] }`. Path functions return repo-relative paths with `/`, and directory paths end in `/`. Path functions throw `InvalidNameError` for a bad package name, a bad project id, or a version that is not semver or holds an upper-case letter.

Parallel work: task 1 runs first. Tasks 2, 3 and 4 can then run in parallel, because each owns different files. Task 5 needs tasks 2 and 3. Task 6 runs last.

## Tasks

- [x] 1. Add the root package, lich.ref and the shared helper module
  - Files owned: `package.json`, `lich.ref`, `scripts/lib.mjs`.
  - `package.json`: `"name": "lich-afterlife"`, `"private": true`, `"type": "module"`, `"engines": { "node": ">=22.12" }`, `"scripts": { "test": "node --test \"test/*.test.mjs\"" }`. No `dependencies` or `devDependencies` key.
  - `lich.ref`: the output of `git -C ../lich rev-parse HEAD`, which is 40 lower-case hex characters, followed by one `\n`.
  - `scripts/lib.mjs` exports:
    - `loadCore()`: builds `resolve(process.env.LICH_DIR ?? "../lich", "packages/core/dist/index.js")` against the cwd and returns `await import(pathToFileURL(path).href)`. On any error it prints exactly `cannot load @lich/core from <absolute path>: build it with npx tsc -b packages/core/tsconfig.build.json` to stderr and calls `process.exit(1)`.
    - `stableJson(value)`: a deep copy with object keys sorted by `Object.keys(o).sort()`, arrays left in order, then `JSON.stringify(copy, null, 2) + "\n"`.
    - `isSemver(v)`: true only for a string matching the official semver 2.0.0 regex.
    - `compareSemver(a, b)`: negative, zero or positive by full semver precedence: compare major, minor and patch as numbers. A version without a prerelease ranks above one with a prerelease. Prerelease identifiers compare one by one, numeric identifiers as numbers and below alphanumeric ones, and a shorter list ranks lower when all shared identifiers are equal. Build metadata is ignored.
    - `readJson(path)`: returns `{ ok: true, value }`, or `{ ok: false, reason }` where the reason is `"is missing"` or `"is not valid JSON"`.
    - `checkHistory(value)`: returns a list of rule strings, empty when valid. The value must be an object with exactly the keys `versions` and `deadReasons`. `versions` is an array whose items have exactly `version` (passes `isSemver`) and `fixes` (a non-empty string). `deadReasons` is an array. Both scripts use this, so the History_File format is defined once.
    - `failureLine(file, rule)`: returns `` `${file}: ${rule}` ``.
  - Finish with `node --check scripts/lib.mjs`, and run `node -e` once to import `loadCore` and print `Object.keys(core).length` to confirm Core loads.
  - Commit "Add root package, lich.ref and script helpers" and push.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 7.1, 7.3, 11.1_

- [x] 2. Write the check script
  - Files owned: `scripts/check-revival.mjs`. Import helpers from `./lib.mjs`.
  - With no argument, print `usage: node scripts/check-revival.mjs <package>` and exit with code 1. Load Core with `loadCore()`.
  - Collect Failure_Lines (`<repo-relative file>: <rule>`) in a list, print them all to stderr at the end, and exit with 0 if the list is empty and 1 otherwise. Every check runs even after an earlier one fails. A check is skipped only when it needs a value an earlier check could not produce.
  - The checks, in this order:
    1. Call `revivalName(pkg)` and `revivalDir(pkg)`. If either throws `InvalidNameError`, print one Failure_Line `<pkg>: <error message>` and exit with code 1.
    2. Source_Manifest is `revivalSourceDir(pkg) + "package.json"`. If it is missing or invalid JSON, add one failure. Otherwise `name` must equal `revivalName(pkg)`, and `version` must be present and pass `isSemver`. `repository` is a string or `{ url }`. Strip `git+`, then `https://github.com/`, `git://github.com/`, `ssh://git@github.com/`, `git@github.com:` or `github:`, and a trailing `.git` and `/`. The `owner/name` left must equal `process.env.GITHUB_REPOSITORY ?? "VarnikaBajpai4/lich-afterlife"`, compared without case. Any other form fails.
    3. Proof_Report, only when the version is valid. Wrap `revivalProofReportPath(pkg, version)` in try/catch, and if it throws, add a failure on the Source_Manifest. Then add a failure if the file is missing or is invalid JSON. Otherwise add one failure per `validateProofReport` error as `<file>: <pointer> <message>`. Add one failure when `verdict !== "pass"`, worded `verdict is "<value>", expected "pass"`, and one when `package !== pkg`.
    4. Spec: add one failure for each missing file among `bugfix.md`, `design.md` and `tasks.md` under `revivalSpecPath(pkg)`.
    5. Souls: the Soul_Folder is `soulPath(pkg, "x")` with the trailing `x.json` removed. If the folder exists, check each `*.json` file in name order. If `soulPath(pkg, stem)` throws, or the file is missing or invalid JSON, or `validateSoul` fails, add one failure naming that file, with the first error.
    6. History_File is `revivalHistoryPath(pkg)`. If it is missing or invalid JSON, add one failure. Otherwise add one failure per rule string from `checkHistory`.
    7. Dead reasons, only when `deadReasons` is an array. Build a probe `{ formatVersion: CATALOGUE_ENTRY_FORMAT_VERSION, original: pkg, revival: revivalName(pkg), versions: [], deadReasons, alive: false, passingProjects: 0, lastCheckedAt: "" }`. Run `validateCatalogueEntry` on it and report on the History_File each error whose pointer starts with `/deadReasons/`.
  - Finish with `node --check scripts/check-revival.mjs`. Running it with no argument must print the usage line and exit with code 1.
  - Commit "Add revival check script" and push.
  - _Requirements: 1.1, 1.3, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 5.4_

- [x] 3. Write the catalogue script
  - Files owned: `scripts/build-catalogue.mjs`. Import helpers from `./lib.mjs`.
  - Define `const ALIVE_THRESHOLD = 1;` at the top with a one-line comment saying the soul pile spec may raise it.
  - Build stage, all in memory. For each directory in `revivals/` in code-unit name order, skipping plain files:
    - `pkg = originalFromSegment(name)`. If it throws, add a failure on `revivals/<name>/` and skip that folder.
    - Read the History_File and check it with `checkHistory`. It also needs at least one version, because the index needs `latestVersion`. A failure skips the entry.
    - `versions`: one `{ version, fixes, proofReport: revivalProofReportPath(pkg, version) }` per history item, sorted ascending with `compareSemver`. `latestVersion` is the last one.
    - `deadReasons`: the History_File list sorted by `stableJson` of each item. The arrays inside each item keep their order.
    - `lastCheckedAt`: among the `proof/*.json` files in `revivalDir(pkg)` that pass `validateProofReport`, take the `endedAt` with the greatest `Date.parse` value. On a tie, keep the lexically greater string. If no report qualifies, add a failure.
    - `passingProjects`: the number of distinct stems of `*.json` files in the Soul_Folder for which `soulPath(pkg, stem)` does not throw and the file passes `validateSoul`. Get the Soul_Folder path as in task 2.
    - `alive = passingProjects >= ALIVE_THRESHOLD`.
    - The entry is `{ formatVersion: CATALOGUE_ENTRY_FORMAT_VERSION, original: pkg, revival: revivalName(pkg), versions, deadReasons, alive, passingProjects, lastCheckedAt }`. Check it with `validateCatalogueEntry`, adding one failure per error on `catalogueEntryPath(pkg)`.
  - Index: `{ formatVersion: CATALOGUE_INDEX_FORMAT_VERSION, items }`. Each item is `{ original, revival, latestVersion, alive, entry: catalogueEntryPath(pkg) }`, and `items` is sorted by `original` in code-unit order. Check it with `validateCatalogueIndex` against `catalogueIndexPath()`.
  - If any failure was collected, print them all to stderr and exit with code 1 before touching `catalogue/`.
  - Write stage: create `catalogue/entries/` if needed. Write `stableJson(value)` to each path only when the bytes differ from what is on disk. Then delete every `*.json` file in `catalogue/entries/` that is not in the expected set. Leave `catalogue/README.md` alone. A write or delete error prints one Failure_Line and exits with code 1.
  - Finish with `node --check scripts/build-catalogue.mjs`.
  - Commit "Add catalogue build script" and push.
  - _Requirements: 1.2, 1.4, 1.6, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 7.1, 7.2, 7.3, 7.4_

- [x] 4. Write the check and publish workflows
  - Files owned: `.github/workflows/check-revival.yml`, `.github/workflows/publish.yml`.
  - Look up full SHAs first, using the latest major release tag of each action: `git ls-remote --tags https://github.com/actions/checkout` and `git ls-remote --tags https://github.com/actions/setup-node`. For an annotated tag, use the peeled `^{}` SHA. Write each `uses:` line as `actions/checkout@<40-char sha> # vX.Y.Z`. Use no other third-party action.
  - Security rules for both files: `${{ secrets.X }}` appears only in `with:` or step `env:`, never inside a `run:` body. Event values, package names, versions and `lich.ref` reach the shell only through `env:` and quoted variables. Lich is checked out from `Pratham2994/lich` into `lich/` with `ref` set to the SHA from `lich.ref`, `token: ${{ secrets.LICH_READ_TOKEN }}` and `persist-credentials: false`. The repo itself is checked out into `afterlife/`, and every script step uses `working-directory: afterlife`.
  - `check-revival.yml`:
    - Trigger on `pull_request` with paths `revivals/**` and `souls/**`. Set `permissions: contents: read`. Name the job `check-revival` on `ubuntu-latest`.
    - Steps: checkout with `fetch-depth: 0`. Read `lich.ref` into `$GITHUB_OUTPUT`, failing unless it matches `^[0-9a-f]{40}$`. Check out Lich. Run `setup-node` with Node 22. In `lich/`, run `npm ci`, `npx tsc -b packages/core/tsconfig.build.json` and `npm run build --workspace lich-cli`.
    - Changed packages: pass `BASE_SHA: ${{ github.event.pull_request.base.sha }}` through `env`. Run `git diff --name-only "$BASE_SHA...HEAD"` and keep segments matching `^(revivals|souls)/([^/]+)/`, without duplicates. Map each segment with a `node --input-type=module -e` call that imports `./scripts/lib.mjs`, runs `loadCore()` and prints `originalFromSegment(segment)`. A segment that does not decode fails the step. Skip a segment when neither `revivals/<seg>` nor `souls/<seg>` exists. Write the names as a multi-line `$GITHUB_OUTPUT` value.
    - Check step: loop over the names, run `node scripts/check-revival.mjs "$pkg"`, remember any non-zero exit, and fail after the loop.
    - Checker step: a separate step with `id: changed` on the changed-packages step and `if: ${{ !cancelled() && steps.changed.outcome == 'success' }}` here, so it runs even when the check step fails. For each soul file of each changed package, run `node ../lich/packages/cli/dist/bin.js check "<soul file>"`, after confirming the argument form with `--help` at the pinned commit. If the binary is missing or a run exits with code 3, append `checker not run: lich-cli check is not available at this lich commit` to `$GITHUB_STEP_SUMMARY` once and pass. Exit code 0 passes. Any other code fails the step.
  - `publish.yml`:
    - Trigger on `push` to `main` with paths `revivals/**`, plus `workflow_dispatch`. Set `permissions:` to exactly `id-token: write` and `contents: write`. Use `concurrency: { group: publish, cancel-in-progress: false }`. Name the job `publish`.
    - Steps: checkout of this repo, keeping its default credentials for the later push. Read `lich.ref`, check out Lich and set up Node 24 with `registry-url: https://registry.npmjs.org`. Fail unless `npm --version` is 11.5.1 or newer. In `lich/`, run `npm ci` and `npx tsc -b packages/core/tsconfig.build.json`.
    - Publish loop over `revivals/*/source/package.json` only. Read `name` and `version` with `node -p`. Run `npm view "$name@$version" version`. Empty output or E404 means not published, and any other error fails. Skip published versions. Run `npm view "$name" name` to see whether the package exists. Split the publish into two steps or two commands so that `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}` is set in `env` only for the first publish of a new package. An existing package publishes with no token, so OIDC trusted publishing applies. Both run `npm publish --provenance --access public` in that `source/` folder.
    - Run `node scripts/build-catalogue.mjs`.
    - Commit step: set `user.name` to `github-actions[bot]` and `user.email` to `41898282+github-actions[bot]@users.noreply.github.com` with `git -c` flags, not `git config`. Run `git add catalogue/`. If `git diff --cached --quiet` succeeds, stop. Otherwise commit `Rebuild catalogue [skip ci]` and run `git push origin HEAD:main`.
  - Parse each file with `ruby -ryaml -e 'YAML.load_file(ARGV[0])' <file>` (or `actionlint` if installed). If neither is available, review indentation and every `${{ }}` by hand.
  - Commit "Add check and publish workflows" and push.
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 10.1, 10.2, 10.3_

- [x] 5. Add the fixture and the end-to-end test
  - [x] 5.1 Create the committed fixture
    - Files owned: everything under `test/fixtures/`.
    - `revivals/fake-pkg/source/package.json`: `"name": "@lich-afterlife/fake-pkg"`, `"version": "1.0.0"`, `"description"`, `"license": "MIT"`, `"main": "index.js"`, `"repository": { "type": "git", "url": "git+https://github.com/VarnikaBajpai4/lich-afterlife.git" }`. `source/index.js` has one line exporting a function.
    - `revivals/fake-pkg/spec/bugfix.md`, `design.md` and `tasks.md`: one short line each.
    - `revivals/fake-pkg/proof/1.0.0.json`: a Proof_Report with `package: "fake-pkg"`, `oldVersion: "0.9.0"`, new version `1.0.0`, `verdict: "pass"` and `endedAt: "2025-01-01T00:00:00.000Z"`. Fill the other fields from the Proof_Report definition in Core (`packages/core/src/schema-defs.ts` and `report.ts` in `../lich`, read only).
    - `revivals/fake-pkg/history.json`: `{ "versions": [{ "version": "1.0.0", "fixes": "0.9.0" }], "deadReasons": [<one "deprecated" reason> ] }`, with the reason shaped by the Core `DeadReason` definition.
    - `souls/fake-pkg/demo-app.json`: one soul shaped by the Core soul definition.
    - Confirm the proof and soul files with a `node --input-type=module -e` call using `validateProofReport` and `validateSoul`. Then run `node scripts/check-revival.mjs fake-pkg` with `test/fixtures` as the cwd, `LICH_DIR` pointing at `../lich` as an absolute path, and `GITHUB_REPOSITORY=VarnikaBajpai4/lich-afterlife`. It must exit with code 0. This is a single run, not the test suite.
    - Commit "Add fake-pkg test fixture" and push.
    - _Requirements: 11.2_
  - [x] 5.2 Write the end-to-end test
    - Files owned: `test/e2e.test.mjs`. Use `node:test`, `node:assert/strict`, `node:child_process` (`spawnSync`), `node:fs` and `node:os`.
    - Resolve the absolute `LICH_DIR` the same way as `loadCore`, from the repo root, and import Core. If the import fails, fail the test with the Core-load line. Do not skip.
    - Copy `test/fixtures/` with `fs.cpSync` into `good/` and `broken/` inside one `mkdtempSync` folder. In `broken/`, set the `verdict` of `revivals/fake-pkg/proof/1.0.0.json` to `"fail"`. Remove the temporary folder in an `after` hook.
    - Run each script as `process.execPath` with the absolute script path, `cwd` set to the copy, and `env` holding the absolute `LICH_DIR` and `GITHUB_REPOSITORY=VarnikaBajpai4/lich-afterlife`.
    - `check-revival fake-pkg` on `good/` exits with 0. On `broken/` it exits with 1, and stderr contains `revivals/fake-pkg/proof/1.0.0.json`.
    - Write `good/catalogue/entries/stale-pkg.json` holding `{}`. Run `build-catalogue` twice. After each run, read `catalogue/index.json` and `catalogue/entries/fake-pkg.json` as bytes. The two reads must be byte-identical, `stale-pkg.json` must be gone, and each file must pass its Core validator.
    - Compare the parsed index with this literal: `{ formatVersion: 1, items: [{ original: "fake-pkg", revival: "@lich-afterlife/fake-pkg", latestVersion: "1.0.0", alive: true, entry: "catalogue/entries/fake-pkg.json" }] }`.
    - Compare the parsed entry with a literal: `formatVersion: 1`, `original: "fake-pkg"`, `revival: "@lich-afterlife/fake-pkg"`, `versions: [{ version: "1.0.0", fixes: "0.9.0", proofReport: "revivals/fake-pkg/proof/1.0.0.json" }]`, `deadReasons` written out to match the fixture, `alive: true`, `passingProjects: 1`, `lastCheckedAt: "2025-01-01T00:00:00.000Z"`.
    - Run `npm publish --dry-run` with `cwd` at `good/revivals/fake-pkg/source/` and expect exit code 0. Use `npm.cmd` on Windows.
    - Give the test a 120-second timeout.
    - Finish with `node --check test/e2e.test.mjs`. Do not run `npm test` here.
    - Commit "Add end-to-end test for scripts" and push.
    - _Requirements: 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9_

- [-] 6. Final check, review and push
  - Run `npm test` once. If it fails, fix the cause in the owning file and run it one more time at most. Never loop it. A run that only times out is machine load: report it and change no code.
  - Read `git diff main...HEAD` and remove anything the tasks did not ask for. Confirm the diff has no secret or token value, nothing under `../lich` changed (`git -C ../lich status --short` lists no tracked change), every `uses:` line has a 40-character SHA and version comment, and `lich.ref` equals `git -C ../lich rev-parse HEAD`.
  - If anything changed, commit "Tidy afterlife-core scripts and tests" and run `git push -u origin p2/afterlife-core`. Open no pull request, then stop.
  - _Requirements: 10.1, 10.2, 11.1, 11.9_

## Notes

- The plan has no unit, property or optional test tasks (11.9), and `npm test` runs at most twice, both in task 6.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2", "3", "4"] },
    { "id": 2, "tasks": ["5.1"] },
    { "id": 3, "tasks": ["5.2"] },
    { "id": 4, "tasks": ["6"] }
  ]
}
```

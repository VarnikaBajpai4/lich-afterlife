# Design Document

## Overview

This design adds the first tooling to lich-afterlife. Two Node scripts share one small helper module. Two GitHub Actions workflows call them. One end-to-end test runs both scripts against a committed fixture.

All rules about names, paths and formats come from `@lich/core`. The scripts import the built Core from a Lich checkout and never copy its logic. The repo has no npm dependencies, so the only things that can change a result are the Afterlife_Repo contents and the Lich commit in `lich.ref`.

Both scripts treat the current working directory as the Afterlife_Repo root. The workflows run them from the repo root, and the E2E_Test runs them from a temporary copy.

## Architecture

```mermaid
flowchart LR
  subgraph Afterlife_Repo
    R[revivals/] --> CS[check-revival.mjs]
    S[souls/] --> CS
    R --> BC[build-catalogue.mjs]
    S --> BC
    BC --> C[catalogue/]
    L[lib.mjs] --> CS
    L --> BC
  end
  Core["@lich/core dist (Lich_Dir)"] --> L
  CW[check-revival.yml] --> CS
  CW --> CLI[lich-cli check]
  PW[publish.yml] --> NPM[(npm)]
  PW --> BC
```

## Components and Interfaces

### File layout

```
package.json                 no dependencies, "test": "node --test \"test/*.test.mjs\""
lich.ref                     40-character Lich commit SHA
scripts/lib.mjs              loadCore, stableJson, compareSemver, isSemver, fail helpers
scripts/check-revival.mjs    node scripts/check-revival.mjs <package>
scripts/build-catalogue.mjs  node scripts/build-catalogue.mjs
.github/workflows/check-revival.yml
.github/workflows/publish.yml
test/e2e.test.mjs
test/fixtures/revivals/fake-pkg/...
test/fixtures/souls/fake-pkg/<project-id>.json
```

`package.json` sets `"type": "module"`, `"private": true` and `"engines": { "node": ">=22.12" }` to match Lich.

### `scripts/lib.mjs`

```js
// Resolves LICH_DIR against the repo root (cwd) and imports Core by file URL.
export async function loadCore(): Promise<Core>
// JSON.stringify of a deep copy with object keys sorted, two-space indent, final "\n".
export function stableJson(value): string
export function isSemver(v): boolean          // semver 2.0.0 regex
export function compareSemver(a, b): number   // full semver precedence, prerelease rules included
export function readJson(path): { ok: true, value } | { ok: false, reason }
```

`loadCore` builds the path `resolve(process.env.LICH_DIR ?? "../lich", "packages/core/dist/index.js")` and calls `import(pathToFileURL(path).href)`. On any error it prints exactly one line and exits with code 1:

```
cannot load @lich/core from <absolute path>: build it with npx tsc -b packages/core/tsconfig.build.json
```

`stableJson` sorts keys in code-unit order (`Object.keys(o).sort()`), which does not depend on locale. It does not reorder arrays; the Catalogue_Script sorts its lists itself.

### `scripts/check-revival.mjs`

Input: one Original_Package argument. With no argument it prints `usage: node scripts/check-revival.mjs <package>` and exits with code 1.

The script collects failures in a list and prints them at the end, one Failure_Line each, in the form `<repo-relative file>: <rule>`. It exits with code 0 when the list is empty and 1 otherwise. Every check below runs, even after an earlier one fails. The only exception is a check that needs a value an earlier check could not produce. For example, the Proof_Report path needs a valid version.

1. **Name.** `revivalName(pkg)` and `revivalDir(pkg)`. If Core throws `InvalidNameError`, the script prints one Failure_Line for the package argument and exits with code 1, because no path can be derived.
2. **Source_Manifest** (`revivalSourceDir(pkg) + "package.json"`). Missing or invalid JSON gives one failure. Otherwise the script checks these fields:
   - `name` must equal `revivalName(pkg)`.
   - `version` must be present and pass `isSemver`.
   - `repository` (a string or `{ url }`) must name the Afterlife_Repo on GitHub. The script normalises `git+https://`, `https://`, `git://`, `github:` and a trailing `.git`, then compares `owner/name` without case against `process.env.GITHUB_REPOSITORY ?? "VarnikaBajpai4/lich-afterlife"`.
3. **Proof_Report** (`revivalProofReportPath(pkg, version)`, only when the version is valid). The script reports a missing file or invalid JSON. Otherwise it adds one failure per `validateProofReport` error, as `<file>: <pointer> <message>`, and one failure each when `verdict !== "pass"` or `package !== pkg`.
4. **Spec.** One failure for each missing file among `bugfix.md`, `design.md` and `tasks.md` under `revivalSpecPath(pkg)`.
5. **Souls.** If `souls/<segment>/` exists, the script validates each `*.json` file in it with `validateSoul`. A failing file gives one Failure_Line naming that file, with the first error. A file whose stem is not a valid project id also fails, because `soulPath(pkg, stem)` throws for it. The Soul_Folder path comes from `soulPath(pkg, "x")` minus the file name, so the script never builds the segment itself.
6. **History_File** (`revivalHistoryPath(pkg)`). Missing or invalid JSON gives one failure. The format check requires an object with exactly the keys `versions` and `deadReasons`. Each `versions` item must have exactly `version` (passing `isSemver`) and `fixes` (a non-empty string). `deadReasons` must be an array.
7. **Dead reasons.** Core exports no validator for a single `DeadReason`, so the script builds a probe Catalogue_Entry: `{ formatVersion: CATALOGUE_ENTRY_FORMAT_VERSION, original: pkg, revival, versions: [], deadReasons, alive: false, passingProjects: 0, lastCheckedAt: "" }`. It runs `validateCatalogueEntry` on the probe and reports each error whose pointer starts with `/deadReasons/`. This reuses the exact Core schema and so stays correct when Core adds a reason kind.

### `scripts/build-catalogue.mjs`

The script runs in two stages: build and validate everything in memory, then write. Nothing in `catalogue/` changes until every file has passed its Core check.

**Build stage**, for each folder name in `revivals/`, skipping files such as `README.md`:

- `pkg = originalFromSegment(segment)`. If that throws, the script reports a failure.
- History_File is parsed with the same format rules as the Check_Script. It must have at least one version, because the index needs `latestVersion`.
- `versions`: one `{ version, fixes, proofReport: revivalProofReportPath(pkg, version) }` per history item, sorted by `compareSemver` ascending.
- `deadReasons`: from the History_File, sorted by `stableJson` of each item. The arrays inside each reason keep their written order, so the output depends only on the input bytes.
- `lastCheckedAt`: the `endedAt` with the greatest `Date.parse` value among the `proof/*.json` files that pass `validateProofReport`. A tie keeps the lexically greater string. If no report qualifies, the script reports a failure.
- `passingProjects`: the number of distinct file stems in the Soul_Folder whose file passes `validateSoul` and whose stem is a valid project id. The file name is the project id under `soulPath`, so distinct stems are distinct projects.
- `alive = passingProjects >= ALIVE_THRESHOLD`, with `ALIVE_THRESHOLD = 1` as a named constant in the script.
- Each entry is checked with `validateCatalogueEntry`.

The index is `{ formatVersion: CATALOGUE_INDEX_FORMAT_VERSION, items }`. Each item is `{ original, revival, latestVersion, alive, entry: catalogueEntryPath(pkg) }`, and `items` is sorted by `original` in code-unit order. The index is checked with `validateCatalogueIndex`.

If any failure was collected, the script prints the Failure_Lines and exits with code 1, and `catalogue/` is untouched.

**Write stage.** For each file, the script writes `stableJson(value)` only when the bytes differ from what is on disk, so unchanged files keep their timestamps. It then deletes every `catalogue/entries/*.json` file that is not in the expected set. The expected set and the index path both come from `catalogueEntryPath` and `catalogueIndexPath`. A write error at this point is an I/O fault. The script reports it and exits with code 1, and the next run repairs the output.

### `.github/workflows/check-revival.yml`

```yaml
on:
  pull_request:
    paths: ["revivals/**", "souls/**"]
permissions:
  contents: read
jobs:
  check-revival:   # stable name for branch protection
```

Steps:

1. Check out the Afterlife_Repo into `afterlife/` with `fetch-depth: 0`, so the PR base commit is present.
2. Read `afterlife/lich.ref` and fail unless it is 40 lower-case hex characters.
3. Check out `Pratham2994/lich` at that SHA into `lich/`, with `token: ${{ secrets.LICH_READ_TOKEN }}` and `persist-credentials: false`, so the token is not left in `.git/config` for later steps. With these sibling folders the default `LICH_DIR` of `../lich` works without being set.
4. `actions/setup-node` with Node 22, then in `lich/` run `npm ci`, `npx tsc -b packages/core/tsconfig.build.json` and `npm run build --workspace lich-cli`.
5. **Changed packages.** Run `git diff --name-only "$BASE_SHA...HEAD"`, with `BASE_SHA` passed through `env` from `github.event.pull_request.base.sha`. The step keeps paths matching `^(revivals|souls)/([^/]+)/`, removes duplicate segments, and maps each segment through `originalFromSegment` in a short `node --input-type=module -e` call that imports `scripts/lib.mjs`. A segment that does not decode fails the job. A segment with neither folder left in the working tree (a deleted revival) is skipped. The list goes to `$GITHUB_OUTPUT`, one name per line. No third-party changed-files action is used.
6. **Check step.** The step loops over the names in bash and runs `node scripts/check-revival.mjs "$pkg"` for each. Every name is quoted, and the names are valid npm names because Core produced them. The step records any non-zero exit and fails after the loop, so every package is reported.
7. **Checker step.** For each soul file of each changed package, the step runs `node ../lich/packages/cli/dist/bin.js check <soul file>`. The arguments follow `lich-cli check --help` at the pinned commit. The step handles the result like this:
   - If the binary is missing, or any run exits with code 3 (`EXIT.notBuilt`), the step appends `checker not run: lich-cli check is not available at this lich commit` to `$GITHUB_STEP_SUMMARY` once and passes.
   - Exit code 0 passes.
   - Any other exit code fails the step.

   At the current Lich commit, `check` is a stub that exits with code 3, so this step will report "not run" until the checker lands.

### `.github/workflows/publish.yml`

```yaml
on:
  push:
    branches: [main]
    paths: ["revivals/**"]
  workflow_dispatch:
permissions:
  id-token: write
  contents: write
concurrency: { group: publish, cancel-in-progress: false }
jobs:
  publish:
```

Steps:

1. Check out the Afterlife_Repo into `afterlife/` and Lich into `lich/` at `lich.ref`, using the same `LICH_READ_TOKEN` and `persist-credentials: false` as the check workflow. The Catalogue_Script needs Core here as well.
2. `actions/setup-node` with `node-version: 24` and `registry-url: https://registry.npmjs.org`. A follow-up step fails the job unless `npm --version` is 11.5.1 or newer, which is the first npm release with OIDC trusted publishing.
3. Build Core with `npx tsc -b packages/core/tsconfig.build.json` in `lich/` (`npm ci` first).
4. **Publish loop** over `revivals/*/source/package.json`, the only place publishing reads from:
   - Read `name` and `version` with `node -p`.
   - Run `npm view "$name@$version" version`. Empty output or an E404 means the version is not published. Any other error fails the job.
   - Run `npm view "$name" name` to find out whether the package exists.
   - If the package does not exist, run `npm publish --provenance --access public` in that folder with `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}` set through `env` for that command only.
   - If the package exists, run the same command without `NODE_AUTH_TOKEN`, so npm authenticates by OIDC against the trusted publisher configured for this workflow.
5. Run `node scripts/build-catalogue.mjs` from the repo root.
6. **Commit.** Set the git user to `github-actions[bot]` with the email `41898282+github-actions[bot]@users.noreply.github.com`. Run `git add catalogue/`, then `git diff --cached --quiet`. If nothing changed, the step skips the commit. Otherwise it commits `Rebuild catalogue [skip ci]` and pushes to `main`. This checkout keeps its default `GITHUB_TOKEN` credentials so the push works.

The `paths` filter already excludes `catalogue/**`, so the bot commit would not start the workflow again even without `[skip ci]`. Having both guards stops a loop if either one changes later.

### Security

- Every third-party action (`actions/checkout`, `actions/setup-node`) is pinned to a full 40-character commit SHA with a trailing `# vX.Y.Z` comment. The implementing task looks up each SHA with `git ls-remote https://github.com/<owner>/<action> refs/tags/<tag>`, using the peeled `^{}` SHA for annotated tags. This design does not record SHAs.
- Secrets appear only as `${{ secrets.X }}` in action inputs or step `env`, never inside a `run:` script body, so GitHub masks them and they never reach shell history or command lines.
- Values from the event (the base SHA) and from files (package names, versions, `lich.ref`) reach shell commands only through `env` and quoted variables, never by `${{ }}` substitution inside `run:`.
- The check workflow uses `pull_request`, not `pull_request_target`, so code from a fork never runs with secrets.

## Data Models

**History_File** (owned by this repo):

```json
{
  "versions": [{ "version": "1.0.0", "fixes": "0.9.0" }],
  "deadReasons": [{ "kind": "deprecated", "versions": [ ... ] }]
}
```

No other keys are allowed at either level. **Catalogue_Entry** and **Catalogue_Index** are the Core `CatalogueEntryDef` and `CatalogueIndexDef` formats; the scripts define no shapes of their own.

**Failure_Line**: `<repo-relative path>: <rule>`, for example `revivals/fake-pkg/proof/1.0.0.json: verdict is "fail", expected "pass"`.

## Error Handling

The script and workflow sections above give each case. In short:

| Situation | Behaviour |
|---|---|
| Core missing or not built | One line naming the Core path, exit code 1 |
| No package argument | Usage line, exit code 1 |
| Name rejected by Core | One Failure_Line, exit code 1, no further checks |
| File missing or invalid JSON | One Failure_Line; other checks continue |
| Catalogue validation fails | Failure_Lines, `catalogue/` untouched, exit code 1 |
| `npm view` error other than E404 | Publish job fails |

## Decisions

1. **Only `verdict: "pass"` is accepted.** A `"weak"` verdict means the proof is incomplete, and nothing incomplete is published.
2. **The History_File format is owned here.** Core has no history format, and the catalogue needs `versions` and `deadReasons` from somewhere under this repo's control.
3. **`lastCheckedAt` is the latest proof `endedAt`.** It is the last time a check really ran, and it comes from committed data, so the output is reproducible.
4. **`passingProjects` counts distinct valid souls.** The file stem is the project id, so one valid file per stem gives one project.
5. **`ALIVE_THRESHOLD = 1`, as a named constant.** One passing project proves that real use exists, and the soul pile spec can raise the threshold later in one place.
6. **Output is `JSON.stringify` with sorted keys, two-space indent and a final `\n`.** This gives byte-stable files with no dependency, so the publish workflow commits only real changes.
7. **Core is loaded with `import(pathToFileURL(LICH_DIR/packages/core/dist/index.js))`.** This uses the same code as the CLI and web API, and a file URL is the only form that works on every platform.
8. **Checker exit codes.** 0 passes. Code 3, or a missing binary, writes `checker not run: lich-cli check is not available at this lich commit` and passes. Any other code fails. The workflow is usable now and turns strict when the checker lands.
9. **Review item 1: `LICH_READ_TOKEN` is accepted.** The Lich checkout needs a read token. It goes in as an action input with `persist-credentials: false` to keep its exposure small.
10. **Review item 2: first publish by `NPM_TOKEN`, then trusted publishing.** npm can only attach a trusted publisher to a package that already exists ([npm docs](https://docs.npmjs.com/trusted-publishers)). The first publish therefore uses `NPM_TOKEN` with `--provenance`, and a maintainer then turns on trusted publishing for that package.
11. **Review item 3: the workflow commits `catalogue/` only, as `github-actions[bot]`, with `[skip ci]` and a `paths` filter.** No other file can enter a bot commit, and the two guards together prevent a publish loop.
12. **The job names `check-revival` and `publish` stay fixed.** Branch protection refers to jobs by name.
13. **Actions are pinned to full SHAs.** A moved tag cannot change what runs. The SHAs are looked up during implementation with `git ls-remote`.
14. **Test layout uses `fake-pkg` 1.0.0 fixing 0.9.0.** It is a simple name whose segment equals the name, so the literal expected values in the test stay readable.
15. **`publish.yml` uses Node 24 from `setup-node`, with an npm version guard.** Node 24 bundles npm 11, and the guard fails the job clearly if npm is older than 11.5.1. This avoids running `npm install -g npm@latest`, which would install an unpinned tool in a job that holds publish rights.

The three extra behaviours stay: 6.3 keeps a bad build from replacing good data, 6.7 keeps entries in step with deleted revivals, and 1.3 and 1.4 name the path to build instead of printing a stack trace.

## Known Risks

- `LICH_READ_TOKEN` is not passed to `pull_request` runs from forks, so fork PRs will fail at the Lich checkout. Same-repo branches work. Switching to `pull_request_target` would expose the secret to fork code, so this design does not do it.
- If branch protection on `main` blocks `GITHUB_TOKEN` pushes, the catalogue push fails until the settings allow `github-actions[bot]`.
- Nothing checks that the Source_Manifest version is listed in the History_File, so a published version could be missing from the catalogue. Requirement 4 does not ask for it.

## Testing Strategy

The repo has one test file, `test/e2e.test.mjs`, run by `npm test` (`node --test "test/*.test.mjs"`). It has no unit tests and no property-based tests.

**Fixture** under `test/fixtures/`:

- `revivals/fake-pkg/source/package.json`: name `@lich-afterlife/fake-pkg`, version `1.0.0`, repository pointing to the Afterlife_Repo, plus a one-line `index.js`.
- `revivals/fake-pkg/spec/` with `bugfix.md`, `design.md` and `tasks.md`.
- `revivals/fake-pkg/proof/1.0.0.json`: a Proof_Report with `package: "fake-pkg"`, `oldVersion: "0.9.0"`, `verdict: "pass"` and a fixed `endedAt`. The implementing task confirms it with `validateProofReport`.
- `revivals/fake-pkg/history.json` with one version and one `deprecated` dead reason.
- `souls/fake-pkg/<project-id>.json`: one soul that passes `validateSoul`.

**Test flow:**

1. Resolve `LICH_DIR` the same way the scripts do, load Core, and fail with the Core-load line if Core is not built. A skip would let a missing build pass unnoticed.
2. Copy the fixture into `mkdtemp()` twice: `good/` and `broken/`. In the broken copy, set the Proof_Report `verdict` to `"fail"`. Set `GITHUB_REPOSITORY` for the child processes so the repository check does not depend on the runner.
3. Run the Check_Script on `good/`: expect exit code 0.
4. Run the Check_Script on `broken/`: expect exit code 1 and output containing `proof/1.0.0.json`.
5. Write a stale `catalogue/entries/stale-pkg.json` into `good/`. Run the Catalogue_Script and read every Catalogue file. Run it again and read them again. Expect the two reads to be byte-identical, the stale entry to be gone, both files to pass `validateCatalogueEntry` and `validateCatalogueIndex`, and the parsed content to equal literal objects written in the test (for example `passingProjects: 1`, `alive: true`, `lastCheckedAt` equal to the fixture `endedAt`, and `entry: "catalogue/entries/fake-pkg.json"`).
6. Run `npm publish --dry-run` in `good/revivals/fake-pkg/source/`: expect exit code 0.

The workflows are checked by running them on a real pull request and a real merge, because the test cannot reproduce GitHub Actions.

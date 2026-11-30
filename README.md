# lich-afterlife

Fixed copies of dead npm packages, each with the proof that the fix keeps the old behaviour. Every package here is published to npm as `@lich-afterlife/<name>`. This repo is the shared store behind [Lich](https://github.com/Pratham2994/lich).

**Status:** being set up. There are no revivals yet, and the workflows listed below are not written yet.

## What is in here

A dead package is one that projects still depend on, but that has a known security hole, is deprecated, or has an archived repo. Lich records how a project really uses such a package, Kiro writes the smallest fix, and plain code (no AI) checks the fix against every recorded call. When the check passes, the fix comes here as a revival.

| Folder | What it holds |
|---|---|
| `revivals/<package>/` | One revived package: the fixed source, the Kiro spec that produced the fix, the proof report and the version history |
| `souls/<package>/` | Trimmed public souls, one file per project that uses the revival |
| `catalogue/` | JSON that the Lich web app and CLI read: the list of revivals and the status of each |
| `cache/` | npm metadata, refreshed every night, so scans make fewer calls to the npm registry |

The exact paths and file formats are defined in `packages/core` in the Lich repo (`src/afterlife.ts` and the JSON Schemas). The CLI, the web API and the workflows here all use those definitions, and CI rejects a file that does not match its schema.

## Words

| Word | Meaning |
|---|---|
| Soul | The recorded usage of one package by one project: every call, its inputs and its output, plus the Node version, locale and time zone |
| Trimmed soul | A shared copy of a soul with duplicate calls removed |
| Revival | A fixed copy of a dead package, published as `@lich-afterlife/<name>` |
| The pile | All public souls for one revival. Every new fix must pass all of them |
| Proof report | The result of the check: how many recorded calls match, the diff, the spec and the credits used |

## Using a revival

Add an override to your `package.json`. npm then installs the revival wherever the dead package appears, including deep inside other packages. For example, once `@lich-afterlife/url-regex` exists:

```json
{
  "overrides": {
    "url-regex": "npm:@lich-afterlife/url-regex@1.0.0"
  }
}
```

Then run `npm install`. You do not normally write this by hand: the Lich GitHub App opens a pull request in your repo with the override, a CI workflow that checks the revival against your own tests, and the proof report.

## How a revival gets in

1. A pull request adds a new revival, or a new version of one. It comes from the Lich CLI or the Lich Kiro Power, after the check passed in the project that needed the fix.
2. `check-revival.yml` validates every file against the schemas, runs the checker against every public soul for that package, and checks that the spec matches the fix.
3. When every check passes, the pull request merges.
4. `publish.yml` publishes the package to npm with trusted publishing and provenance, then rebuilds `catalogue/`.

Souls arrive the same way. When a public project starts using a revival, its CI sends a trimmed soul as a pull request. `accept-soul.yml` checks that the soul came from a real CI run of that project, replays it against the revival and merges it. From then on, every new fix to that package must pass it as well. Each project that joins makes the check stricter for everyone.

## Workflows (planned)

| Workflow | Runs when | Job |
|---|---|---|
| `check-revival.yml` | A pull request adds or changes a revival, and every night | Validates the files and runs the checker against every soul; the nightly run replays every soul against every revival |
| `accept-soul.yml` | A pull request adds a soul | Verifies it came from a real CI run, replays it, merges |
| `publish.yml` | A merge to `main` | `npm publish --provenance` with trusted publishing (no stored token), then rebuilds `catalogue/` |
| `nightly.yml` | Every night | Rechecks advisories, refreshes `cache/`, updates each revival's status |

The workflows run `lich-cli`, the same engine users run in their own CI, so a check here gives the same answer as a check in a user's repo.

## Rules that keep the pile honest

- A soul counts only if it was recorded in that project's own GitHub CI. A soul uploaded by hand is rejected.
- A revival stays "alive" only while souls from a minimum number of independent projects pass against it.
- Revivals are published only from GitHub Actions, with npm provenance and no stored tokens.
- Every pull request shows the full diff of the fix.
- Private repos never share their souls. Public repos share a trimmed soul by default and can opt out.

## Licences

The workflows and tooling in this repo are under the MIT licence (see `LICENSE`). Each revival keeps the licence of the original package and ships with a copy of it.

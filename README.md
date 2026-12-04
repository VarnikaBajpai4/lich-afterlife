# lich-afterlife

The shared home of revived npm packages. Each one is a fixed copy of a dead package, published to npm as `@lich-afterlife/<name>`, with proof that the fix keeps the old behavior.

Video: https://youtu.be/ (link added after upload)

This repo is the store behind [Lich](https://github.com/Pratham2994/lich). It is built to run without a person in the loop: a pull request that passes the checks merges itself and publishes itself.

![Three Kiro windows open at once, one per repo, the afterlife spec on the left](docs/images/three-kiro-windows.png)

## The problem

A package nobody maintains can carry a security advisory with no fixed version. `npm audit` says "No fix available" and every project that uses it is stuck. Fixing it once per project wastes work, and a fix nobody checks is a risk of its own.

## What is here now

| Revival | Fixes | Result |
|---|---|---|
| `@lich-afterlife/url-regex` 1.0.1 | url-regex 5.0.0, CVE-2020-7661 (no upstream fix) | 14 of 14 recorded calls match. The attack input takes 0.1 ms instead of over 1,000 ms. The demo app `linkpeek` using it matched 16 of 16 of its own calls. |
| `@lich-afterlife/useragent` 1.0.0 | useragent, security advisory GHSA-mgfv-m47x-4wqp | Opened as lich-afterlife #10. It passed `check-revival` and merged itself, and then published. |

## Use a revival

Add an npm override. npm then installs the revival wherever the dead package appears, even deep inside other packages:

```json
{
  "overrides": {
    "url-regex": "npm:@lich-afterlife/url-regex@1.0.1"
  }
}
```

Then run `npm install`. You rarely write this by hand. The Lich GitHub App opens a pull request in your repo with the override, and Lich's check replays your own recorded calls on it before you merge. You can also try it in 2 minutes at https://lich-teal.vercel.app/how-it-works#try-it.

## How a revival gets in

1. A pull request adds a revival or a new version. It comes from the Lich CLI or the Lich Kiro Power, after the fix passed in the project that needed it.
2. `check-revival.yml` validates every file against the schemas and replays every public soul for that package against the revival. It runs on each pull request and again every night at 03:17 UTC.
3. When all of it passes, the pull request merges by itself.
4. `publish.yml` publishes the package to npm with provenance, then rebuilds `catalogue/`.

Souls arrive the same way. When a public project starts using a revival, Lich opens a pull request with a trimmed soul. The soul must come from a real CI run of that project. Once merged, every new fix to that package must pass it too. Each project that joins makes the check stricter for everyone.

## Rules that keep it honest

- A soul counts only if it was recorded in that project's own GitHub CI. A soul uploaded by hand is rejected.
- Revivals are published only from GitHub Actions, with npm provenance.
- Every pull request shows the full diff of the fix.
- The proof comes from plain code that replays calls. No AI judges it.
- Private repos never share their souls. Public repos share a trimmed soul by default and can opt out.

## How it was built with Kiro

- The repo was built from a Kiro spec, `afterlife-core` (in `.kiro/specs`), from the requirements through the design to the task list.
- Each revival folder keeps the Kiro bugfix spec that produced the fix, in `revivals/<package>/spec`.
- Kiro writes the fix through the Lich Power (an MCP server and a skill). The checker that proves it is plain code.
- The same engine, `lich-cli`, runs here and in a user's own CI, so a check here gives the same answer as a check in a user's repo.

## Layout

| Folder | What it holds |
|---|---|
| `revivals/<package>/` | The fixed source, the Kiro spec, the proof report, pinned dependencies, attack inputs and the version history |
| `souls/<package>/` | Trimmed public souls, one file per project that uses the revival |
| `catalogue/` | JSON that the Lich site and CLI read: the revivals and their status |
| `cache/` | npm metadata, refreshed every night, so scans make fewer registry calls |
| `.github/workflows/` | `check-revival.yml` and `publish.yml` |

File formats are defined in `packages/core` in the Lich repo, and CI rejects a file that does not match its schema.

## Words

| Word | Meaning |
|---|---|
| Soul | The recorded usage of one package by one project: every call, its inputs and its output, plus the Node version, locale and time zone |
| Trimmed soul | A shared copy of a soul with duplicate calls removed |
| Revival | A fixed copy of a dead package, published as `@lich-afterlife/<name>` |
| The pile | All public souls for one revival. Every new fix must pass all of them |
| Proof report | The result of the check: how many recorded calls match, the diff, the spec and the credits used |

## Related repos

- [lich](https://github.com/Pratham2994/lich): the product, the CLI and the Kiro Power.
- [lich-crew-app](https://github.com/Pratham2994/lich-crew-app): Night Shift, which can open revival pull requests across repos.

## Licences

The workflows and tooling here are MIT (see `LICENSE`). Each revival keeps the licence of the original package and ships a copy of it.

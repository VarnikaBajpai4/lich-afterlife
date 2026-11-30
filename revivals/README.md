# revivals

One folder per revived package, named after the original package. Each folder holds the fixed source, the Kiro bugfix spec that produced the fix, the proof report from the checker and the version history. The package is published to npm as `@lich-afterlife/<name>`.

The file names inside each folder, and the safe folder name for a scoped package (`@scope/name`), are defined in `packages/core/src/afterlife.ts` in the Lich repo.

Beside the proof report for each revival version (`proof/<version>.json`) sit the two files the replay needs: `pins/<version>.json`, the exact dependency versions and integrity hashes of the old package, so CI installs the same tree the souls were recorded on, and, when the advisory has attack inputs, `attacks/<version>.json`.

Do not edit a revival by hand. Every change comes as a pull request, and `check-revival.yml` checks it against every soul in `souls/<package>/`.

# revivals

One folder per revived package, named after the original package. Each folder holds the fixed source, the Kiro bugfix spec that produced the fix, the proof report from the checker and the version history. The package is published to npm as `@lich-afterlife/<name>`.

The file names inside each folder, and the safe folder name for a scoped package (`@scope/name`), are defined in `packages/core/src/afterlife.ts` in the Lich repo.

Do not edit a revival by hand. Every change comes as a pull request, and `check-revival.yml` checks it against every soul in `souls/<package>/`.

# souls

Trimmed public souls, one file per project: `souls/<package>/<project-id>.json`. A soul records how one project uses one package: each call, its inputs and its output, plus the Node version, locale and time zone. A trimmed soul has the duplicate calls removed.

A soul is accepted only if it was recorded in that project's own GitHub CI. `accept-soul.yml` checks this, replays the soul against the revival, and then merges it. Every later fix to the package must pass every soul in its folder.

The file format is the soul JSON Schema in `packages/core` in the Lich repo.

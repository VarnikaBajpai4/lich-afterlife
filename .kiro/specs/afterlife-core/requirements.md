# Requirements Document

## Introduction

This feature adds the first working tooling to lich-afterlife: two Node scripts, two GitHub Actions workflows, a root `package.json` and one end-to-end test. The check script validates a single revival folder and its souls against the formats defined in `@lich/core`. The catalogue script rebuilds `catalogue/` from the revivals and souls in the repo. The check workflow runs on pull requests, and the publish workflow publishes new revival versions to npm and then rebuilds the catalogue.

The scripts load `@lich/core` from a local checkout of the Lich repo. They have no npm dependencies. Nothing in the Lich repo changes.

## Glossary

- **Afterlife_Repo**: this repository, lich-afterlife.
- **Core**: the `@lich/core` build, loaded from `packages/core/dist/index.js` inside the Lich_Dir.
- **Lich_Dir**: the folder holding a Lich checkout, taken from the `LICH_DIR` environment variable, default `../lich` relative to the Afterlife_Repo root.
- **Check_Script**: `scripts/check-revival.mjs`, run as `node scripts/check-revival.mjs <package>`.
- **Catalogue_Script**: `scripts/build-catalogue.mjs`, run as `node scripts/build-catalogue.mjs`.
- **Revival_Folder**: `revivals/<segment>/`, where the segment and all inner paths come from the Core path functions.
- **Soul_Folder**: `souls/<segment>/` for the same package.
- **Original_Package**: the dead npm package name passed to the Check_Script, such as `url-regex` or `@scope/name`.
- **Source_Manifest**: `source/package.json` inside a Revival_Folder.
- **Proof_Report**: `proof/<version>.json` inside a Revival_Folder, where the version is the Source_Manifest version.
- **History_File**: `history.json` inside a Revival_Folder, in the format `{ "versions": [{ "version", "fixes" }], "deadReasons": DeadReason[] }`, owned by the Afterlife_Repo.
- **Catalogue**: `catalogue/index.json` plus one `catalogue/entries/<segment>.json` per revival.
- **Check_Workflow**: `.github/workflows/check-revival.yml`, job name `check-revival`.
- **Publish_Workflow**: `.github/workflows/publish.yml`, job name `publish`.
- **Lich_Ref**: the file `lich.ref` at the Afterlife_Repo root, holding the Lich commit SHA the workflows build against.
- **Failure_Line**: one line of output naming the file and the rule that file broke.
- **E2E_Test**: `test/e2e.test.mjs`, run by `npm test`.

## Requirements

### Requirement 1: Load Core

**User Story:** As a maintainer, I want the scripts to use the Lich definitions directly, so that paths and formats match the CLI and web API.

#### Acceptance Criteria

1. THE Check_Script SHALL load Core from `packages/core/dist/index.js` inside the Lich_Dir.
2. THE Catalogue_Script SHALL load Core from `packages/core/dist/index.js` inside the Lich_Dir.
3. IF Core cannot be loaded, THEN THE Check_Script SHALL print one line naming the expected Core path and exit with code 1.
4. IF Core cannot be loaded, THEN THE Catalogue_Script SHALL print one line naming the expected Core path and exit with code 1.
5. THE Check_Script SHALL derive every Revival_Folder and Soul_Folder path from the Core path functions.
6. THE Catalogue_Script SHALL derive every Revival_Folder, Soul_Folder and Catalogue path from the Core path functions.

### Requirement 2: Check the source package

**User Story:** As a reviewer, I want the package that will be published checked before merge, so that a wrong name or version never reaches npm.

#### Acceptance Criteria

1. WHEN the Check_Script runs for an Original_Package, THE Check_Script SHALL read the Source_Manifest of that Original_Package.
2. IF the Source_Manifest `name` differs from the Core `revivalName` of the Original_Package, THEN THE Check_Script SHALL print a Failure_Line.
3. IF the Source_Manifest `version` is absent or is not a valid semver version, THEN THE Check_Script SHALL print a Failure_Line.
4. IF the Source_Manifest `repository` does not point to the Afterlife_Repo on GitHub, THEN THE Check_Script SHALL print a Failure_Line.
5. IF the Source_Manifest is missing or is not valid JSON, THEN THE Check_Script SHALL print a Failure_Line.

### Requirement 3: Check the proof report

**User Story:** As a reviewer, I want every published version to carry a passing proof, so that no unproven fix is released.

#### Acceptance Criteria

1. IF the Proof_Report for the Source_Manifest version is missing, THEN THE Check_Script SHALL print a Failure_Line.
2. IF the Proof_Report fails the Core `validateProofReport` check, THEN THE Check_Script SHALL print one Failure_Line per reported error.
3. IF the Proof_Report `verdict` is not `"pass"`, THEN THE Check_Script SHALL print a Failure_Line naming the Proof_Report.
4. IF the Proof_Report `package` differs from the Original_Package, THEN THE Check_Script SHALL print a Failure_Line.

### Requirement 4: Check the spec, souls and history

**User Story:** As a reviewer, I want the spec, souls and history checked together with the fix, so that the revival folder is complete and every soul is readable.

#### Acceptance Criteria

1. IF `spec/bugfix.md`, `spec/design.md` or `spec/tasks.md` is missing from the Revival_Folder, THEN THE Check_Script SHALL print one Failure_Line per missing file.
2. WHEN the Soul_Folder exists, THE Check_Script SHALL validate every `.json` file in the Soul_Folder with the Core `validateSoul` check.
3. IF a soul file fails the Core `validateSoul` check, THEN THE Check_Script SHALL print a Failure_Line naming that soul file.
4. IF the History_File is missing, is not valid JSON or does not match the History_File format, THEN THE Check_Script SHALL print a Failure_Line.
5. IF any History_File `deadReasons` entry is not a Core `DeadReason` value, THEN THE Check_Script SHALL print a Failure_Line.

### Requirement 5: Check script result

**User Story:** As a contributor, I want every problem listed in one run, so that I can fix them all before pushing again.

#### Acceptance Criteria

1. THE Check_Script SHALL run every check in Requirements 2 to 4 before exiting.
2. WHEN every check passes, THE Check_Script SHALL exit with code 0.
3. IF one or more checks fail, THEN THE Check_Script SHALL exit with code 1.
4. IF the Check_Script is run without a package argument, THEN THE Check_Script SHALL print a usage line and exit with code 1.

### Requirement 6: Build the catalogue

**User Story:** As the Lich web app and CLI, I want a catalogue that matches the Core formats, so that I can list revivals and their status.

#### Acceptance Criteria

1. WHEN the Catalogue_Script runs, THE Catalogue_Script SHALL write `catalogue/index.json` and one `catalogue/entries/<segment>.json` for each Revival_Folder.
2. THE Catalogue_Script SHALL validate each entry file with the Core `validateCatalogueEntry` check and the index with the Core `validateCatalogueIndex` check before writing.
3. IF any Catalogue file fails its Core check, THEN THE Catalogue_Script SHALL print a Failure_Line, leave `catalogue/` unchanged and exit with code 1.
4. THE Catalogue_Script SHALL set each entry `lastCheckedAt` to the latest `endedAt` among the Proof_Reports of that revival.
5. THE Catalogue_Script SHALL set each entry `passingProjects` to the number of distinct projects with a soul file in the Soul_Folder that passes the Core `validateSoul` check.
6. THE Catalogue_Script SHALL set each entry `alive` to true when `passingProjects` is 1 or more, and to false otherwise.
7. THE Catalogue_Script SHALL remove entry files whose Revival_Folder no longer exists.

### Requirement 7: Stable catalogue output

**User Story:** As a maintainer, I want the same input to give the same bytes, so that the publish workflow commits only real changes.

#### Acceptance Criteria

1. THE Catalogue_Script SHALL write object keys in sorted order.
2. THE Catalogue_Script SHALL write every list in a fixed sorted order.
3. THE Catalogue_Script SHALL write JSON with two-space indentation, `\n` line endings and a final `\n`.
4. WHEN the Catalogue_Script runs twice on the same Afterlife_Repo contents, THE Catalogue_Script SHALL produce byte-identical Catalogue files.

### Requirement 8: Check workflow

**User Story:** As a reviewer, I want every pull request that touches a revival or a soul checked in CI, so that branch protection can require the check.

#### Acceptance Criteria

1. WHEN a pull request changes files under `revivals/**` or `souls/**`, THE Check_Workflow SHALL run.
2. THE Check_Workflow SHALL check out the Afterlife_Repo and the Lich repo at the SHA in the Lich_Ref, using `secrets.LICH_READ_TOKEN` for the Lich checkout.
3. THE Check_Workflow SHALL build Core with `npx tsc -b packages/core/tsconfig.build.json` and then build the Lich CLI.
4. THE Check_Workflow SHALL run the Check_Script once for each package whose Revival_Folder or Soul_Folder the pull request changes.
5. IF the Check_Script exits with a non-zero code for any package, THEN THE Check_Workflow SHALL fail.
6. THE Check_Workflow SHALL run `lich-cli check` for each soul of each changed package in a separate checker step.
7. IF `lich-cli check` exits with code 3 or the `lich-cli` binary is missing, THEN THE Check_Workflow SHALL write "checker not run: lich-cli check is not available at this lich commit" to the job summary and pass the checker step.
8. IF `lich-cli check` exits with any code other than 0 or 3, THEN THE Check_Workflow SHALL fail the checker step.

### Requirement 9: Publish workflow

**User Story:** As a maintainer, I want merged revivals published from CI with provenance, so that users can trust where each package came from.

#### Acceptance Criteria

1. WHEN a push to `main` changes files under `revivals/**`, THE Publish_Workflow SHALL run.
2. WHEN a maintainer starts the Publish_Workflow by `workflow_dispatch`, THE Publish_Workflow SHALL run.
3. THE Publish_Workflow SHALL request only the permissions `id-token: write` and `contents: write`.
4. WHEN a Source_Manifest version is not yet on npm, THE Publish_Workflow SHALL run `npm publish --provenance --access public` from that `source/` folder.
5. WHERE the package does not yet exist on npm, THE Publish_Workflow SHALL authenticate the first publish with `secrets.NPM_TOKEN`.
6. WHERE the package already exists on npm, THE Publish_Workflow SHALL authenticate with npm trusted publishing through OIDC.
7. THE Publish_Workflow SHALL publish only from `revivals/*/source/` folders.
8. WHEN publishing finishes, THE Publish_Workflow SHALL run the Catalogue_Script.
9. WHEN the Catalogue_Script changes files in `catalogue/`, THE Publish_Workflow SHALL commit only `catalogue/` as `github-actions[bot]` with `[skip ci]` in the commit message and push to `main`.
10. WHILE the Catalogue_Script leaves `catalogue/` unchanged, THE Publish_Workflow SHALL skip the commit.

### Requirement 10: Workflow security

**User Story:** As a maintainer, I want the workflows locked down, so that a compromised action or a leaked token cannot publish a bad package.

#### Acceptance Criteria

1. THE Check_Workflow and the Publish_Workflow SHALL pin every third-party action to a full commit SHA.
2. THE Afterlife_Repo SHALL keep every token and secret in GitHub secrets only.
3. THE Check_Workflow and the Publish_Workflow SHALL pass secrets only through environment variables or action inputs, so that GitHub masks them in logs.

### Requirement 11: Root package and test

**User Story:** As a contributor, I want one command that proves the scripts work end to end, so that I can change them with confidence.

#### Acceptance Criteria

1. THE Afterlife_Repo SHALL have a root `package.json` with no dependencies and the script `"test": "node --test \"test/*.test.mjs\""`.
2. THE Afterlife_Repo SHALL hold a committed fixture under `test/fixtures/` for `fake-pkg` version 1.0.0 fixing 0.9.0, with source, spec, Proof_Report, one soul and History_File.
3. WHEN the E2E_Test runs, THE E2E_Test SHALL copy the fixture into a temporary folder as one good copy and one broken copy whose Proof_Report `verdict` is `"fail"`.
4. WHEN the E2E_Test runs the Check_Script on the good copy, THE E2E_Test SHALL expect exit code 0.
5. WHEN the E2E_Test runs the Check_Script on the broken copy, THE E2E_Test SHALL expect exit code 1 and output naming `proof/1.0.0.json`.
6. WHEN the E2E_Test runs the Catalogue_Script twice on the good copy, THE E2E_Test SHALL expect both outputs to pass the Core catalogue checks and to be byte-identical.
7. WHEN the E2E_Test checks Catalogue content, THE E2E_Test SHALL compare against fixed literal values written in the test.
8. WHEN the E2E_Test runs `npm publish --dry-run` in the good copy `source/` folder, THE E2E_Test SHALL expect exit code 0.
9. THE E2E_Test SHALL be the only test file, with no unit tests and no property-based tests.

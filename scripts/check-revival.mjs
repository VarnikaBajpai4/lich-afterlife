// Checks one revival folder against the afterlife rules. Run from the repo root.
import { readdirSync, statSync } from "node:fs";
import { checkHistory, failureLine, isSemver, loadCore, readJson } from "./lib.mjs";

const pkg = process.argv[2];
if (pkg === undefined) {
  process.stderr.write("usage: node scripts/check-revival.mjs <package>\n");
  process.exit(1);
}

const core = await loadCore();
const failures = [];
const fail = (file, rule) => failures.push(failureLine(file, rule));
const errorLine = (error) => `${error.pointer} ${error.message}`;

// 1. Names. Every later path depends on these, so a bad name stops the run.
let revival;
try {
  revival = core.revivalName(pkg);
  core.revivalDir(pkg);
} catch (error) {
  if (!(error instanceof core.InvalidNameError)) throw error;
  process.stderr.write(failureLine(pkg, error.message) + "\n");
  process.exit(1);
}

// 2. Source_Manifest.
const manifestPath = core.revivalSourceDir(pkg) + "package.json";
const expectedRepo = process.env.GITHUB_REPOSITORY ?? "VarnikaBajpai4/lich-afterlife";
let version;
const manifest = readJson(manifestPath);
if (!manifest.ok) {
  fail(manifestPath, manifest.reason);
} else if (manifest.value === null || typeof manifest.value !== "object" || Array.isArray(manifest.value)) {
  fail(manifestPath, "must be a JSON object");
} else {
  const m = manifest.value;
  if (m.name !== revival) {
    fail(manifestPath, `name is ${JSON.stringify(m.name)}, expected ${JSON.stringify(revival)}`);
  }
  if (m.version === undefined) {
    fail(manifestPath, "version is missing");
  } else if (!isSemver(m.version)) {
    fail(manifestPath, `version ${JSON.stringify(m.version)} is not a semver version`);
  } else {
    version = m.version;
  }
  const repo = repositorySlug(m.repository);
  if (repo === undefined || repo.toLowerCase() !== expectedRepo.toLowerCase()) {
    fail(manifestPath, `repository must point to github.com/${expectedRepo}`);
  }
}

// 3. Proof_Report for the manifest version.
if (version !== undefined) {
  let reportPath;
  try {
    reportPath = core.revivalProofReportPath(pkg, version);
  } catch (error) {
    fail(manifestPath, error.message);
  }
  if (reportPath !== undefined) {
    const report = readJson(reportPath);
    if (!report.ok) {
      fail(reportPath, report.reason);
    } else {
      for (const error of core.validateProofReport(report.value).errors) {
        fail(reportPath, errorLine(error));
      }
      const r = report.value;
      if (r !== null && typeof r === "object") {
        if (r.verdict !== "pass") {
          fail(reportPath, `verdict is ${JSON.stringify(r.verdict)}, expected "pass"`);
        }
        if (r.package !== pkg) {
          fail(reportPath, `package is ${JSON.stringify(r.package)}, expected ${JSON.stringify(pkg)}`);
        }
      }
    }
  }
}

// 4. Spec files.
const specDir = core.revivalSpecPath(pkg);
for (const name of ["bugfix.md", "design.md", "tasks.md"]) {
  if (!isFile(specDir + name)) fail(specDir + name, "is missing");
}

// 5. Souls. The folder is optional; each file in it must be a valid soul.
const soulDir = core.soulPath(pkg, "x").slice(0, -"x.json".length);
if (isDirectory(soulDir)) {
  const names = readdirSync(soulDir).filter((n) => n.endsWith(".json")).sort();
  for (const name of names) {
    const file = soulDir + name;
    try {
      core.soulPath(pkg, name.slice(0, -".json".length));
    } catch (error) {
      fail(file, error.message);
      continue;
    }
    const soul = readJson(file);
    if (!soul.ok) {
      fail(file, soul.reason);
      continue;
    }
    const result = core.validateSoul(soul.value);
    if (!result.valid) fail(file, errorLine(result.errors[0]));
  }
}

// 6. History_File.
const historyPath = core.revivalHistoryPath(pkg);
const history = readJson(historyPath);
if (!history.ok) {
  fail(historyPath, history.reason);
} else {
  for (const rule of checkHistory(history.value)) fail(historyPath, rule);

  // 7. Dead reasons, checked with the catalogue entry validator so the rule lives in Core.
  const deadReasons = history.value?.deadReasons;
  if (Array.isArray(deadReasons)) {
    const probe = {
      formatVersion: core.CATALOGUE_ENTRY_FORMAT_VERSION,
      original: pkg,
      revival,
      versions: [],
      deadReasons,
      alive: false,
      passingProjects: 0,
      lastCheckedAt: "",
    };
    for (const error of core.validateCatalogueEntry(probe).errors) {
      if (error.pointer.startsWith("/deadReasons/")) fail(historyPath, errorLine(error));
    }
  }
}

if (failures.length > 0) {
  process.stderr.write(failures.join("\n") + "\n");
  process.exit(1);
}

function repositorySlug(repository) {
  let url = typeof repository === "string" ? repository : repository?.url;
  if (typeof url !== "string") return undefined;
  if (url.startsWith("git+")) url = url.slice("git+".length);
  const prefix = [
    "https://github.com/",
    "git://github.com/",
    "ssh://git@github.com/",
    "git@github.com:",
    "github:",
  ].find((p) => url.startsWith(p));
  if (prefix === undefined) return undefined;
  url = url.slice(prefix.length).replace(/\/+$/, "");
  if (url.endsWith(".git")) url = url.slice(0, -".git".length);
  url = url.replace(/\/+$/, "");
  return /^[^/]+\/[^/]+$/.test(url) ? url : undefined;
}

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

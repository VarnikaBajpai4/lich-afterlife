// Rebuilds catalogue/ from revivals/ and souls/. Builds everything in memory
// first so that a failure leaves catalogue/ untouched.
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  checkHistory,
  compareSemver,
  failureLine,
  loadCore,
  readJson,
  stableJson,
} from "./lib.mjs";

// The soul pile spec may raise this threshold.
const ALIVE_THRESHOLD = 1;

const core = await loadCore();
const failures = [];

function listDir(path) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    return [];
  }
}

function jsonFiles(dir) {
  return listDir(dir)
    .filter((d) => d.isFile() && d.name.endsWith(".json"))
    .map((d) => d.name)
    .sort();
}

function soulFolder(pkg) {
  const probe = core.soulPath(pkg, "x");
  return probe.slice(0, -"x.json".length);
}

function latestEndedAt(pkg) {
  let best;
  for (const name of jsonFiles(core.revivalDir(pkg) + "proof/")) {
    const read = readJson(core.revivalDir(pkg) + "proof/" + name);
    if (!read.ok || !core.validateProofReport(read.value).valid) continue;
    const endedAt = read.value.endedAt;
    if (best === undefined) {
      best = endedAt;
      continue;
    }
    const a = Date.parse(endedAt);
    const b = Date.parse(best);
    if (a > b || (a === b && endedAt > best)) best = endedAt;
  }
  return best;
}

function countPassingSouls(pkg) {
  const folder = soulFolder(pkg);
  const stems = new Set();
  for (const name of jsonFiles(folder)) {
    const stem = name.slice(0, -".json".length);
    let path;
    try {
      path = core.soulPath(pkg, stem);
    } catch {
      continue;
    }
    const read = readJson(path);
    if (read.ok && core.validateSoul(read.value).valid) stems.add(stem);
  }
  return stems.size;
}

function buildEntry(pkg) {
  const historyPath = core.revivalHistoryPath(pkg);
  const history = readJson(historyPath);
  if (!history.ok) {
    failures.push(failureLine(historyPath, history.reason));
    return undefined;
  }
  const rules = checkHistory(history.value);
  if (rules.length === 0 && history.value.versions.length === 0) {
    rules.push("versions must hold at least one version");
  }
  if (rules.length > 0) {
    for (const rule of rules) failures.push(failureLine(historyPath, rule));
    return undefined;
  }

  const versions = history.value.versions
    .map(({ version, fixes }) => ({
      version,
      fixes,
      proofReport: core.revivalProofReportPath(pkg, version),
    }))
    .sort((a, b) => compareSemver(a.version, b.version));

  const deadReasons = [...history.value.deadReasons].sort((a, b) => {
    const x = stableJson(a);
    const y = stableJson(b);
    return x < y ? -1 : x > y ? 1 : 0;
  });

  const lastCheckedAt = latestEndedAt(pkg);
  if (lastCheckedAt === undefined) {
    failures.push(failureLine(core.revivalDir(pkg) + "proof/", "has no valid proof report"));
    return undefined;
  }

  const passingProjects = countPassingSouls(pkg);
  const entry = {
    formatVersion: core.CATALOGUE_ENTRY_FORMAT_VERSION,
    original: pkg,
    revival: core.revivalName(pkg),
    versions,
    deadReasons,
    alive: passingProjects >= ALIVE_THRESHOLD,
    passingProjects,
    lastCheckedAt,
  };
  const entryPath = core.catalogueEntryPath(pkg);
  const result = core.validateCatalogueEntry(entry);
  if (!result.valid) {
    for (const e of result.errors) {
      failures.push(failureLine(entryPath, `${e.pointer} ${e.message}`));
    }
    return undefined;
  }
  return { pkg, entry, entryPath, latestVersion: versions[versions.length - 1].version };
}

// Build stage.
const built = [];
const folders = listDir("revivals")
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
for (const name of folders) {
  let pkg;
  try {
    pkg = core.originalFromSegment(name);
  } catch (err) {
    failures.push(failureLine(`revivals/${name}/`, err.message));
    continue;
  }
  const result = buildEntry(pkg);
  if (result) built.push(result);
}

const items = built
  .map(({ pkg, entry, entryPath, latestVersion }) => ({
    original: pkg,
    revival: entry.revival,
    latestVersion,
    alive: entry.alive,
    entry: entryPath,
  }))
  .sort((a, b) => (a.original < b.original ? -1 : a.original > b.original ? 1 : 0));
const index = { formatVersion: core.CATALOGUE_INDEX_FORMAT_VERSION, items };
const indexPath = core.catalogueIndexPath();
const indexResult = core.validateCatalogueIndex(index);
for (const e of indexResult.errors) {
  failures.push(failureLine(indexPath, `${e.pointer} ${e.message}`));
}

if (failures.length > 0) {
  process.stderr.write(failures.join("\n") + "\n");
  process.exit(1);
}

// Write stage.
function writeIfChanged(path, text) {
  let current;
  try {
    current = readFileSync(path, "utf8");
  } catch {
    current = undefined;
  }
  if (current !== text) writeFileSync(path, text);
}

let current = indexPath;
try {
  const entriesDir = dirname(core.catalogueEntryPath("x")) + "/";
  current = entriesDir;
  mkdirSync(entriesDir, { recursive: true });
  const expected = new Set();
  for (const { entry, entryPath } of built) {
    current = entryPath;
    writeIfChanged(entryPath, stableJson(entry));
    expected.add(entryPath);
  }
  current = indexPath;
  writeIfChanged(indexPath, stableJson(index));
  for (const name of jsonFiles(entriesDir)) {
    const path = entriesDir + name;
    if (expected.has(path)) continue;
    current = path;
    if (existsSync(path)) unlinkSync(path);
  }
} catch (err) {
  process.stderr.write(failureLine(current, err.message) + "\n");
  process.exit(1);
}

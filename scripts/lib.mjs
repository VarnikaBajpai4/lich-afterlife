// Shared helpers for the afterlife scripts. Uses only node: built-ins.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function loadCore() {
  const path = resolve(process.env.LICH_DIR ?? "../lich", "packages/core/dist/index.js");
  try {
    return await import(pathToFileURL(path).href);
  } catch {
    process.stderr.write(
      `cannot load @lich/core from ${path}: build it with npx tsc -b packages/core/tsconfig.build.json\n`,
    );
    process.exit(1);
  }
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortKeys(value[key]);
    return out;
  }
  return value;
}

export function stableJson(value) {
  return JSON.stringify(sortKeys(value), null, 2) + "\n";
}

// The official regex from semver.org (semver 2.0.0).
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function isSemver(v) {
  return typeof v === "string" && SEMVER.test(v);
}

// BigInt so numeric parts beyond Number.MAX_SAFE_INTEGER still compare exactly.
function compareNumeric(a, b) {
  const x = BigInt(a);
  const y = BigInt(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

function compareIdentifier(a, b) {
  const aNum = /^\d+$/.test(a);
  const bNum = /^\d+$/.test(b);
  if (aNum && bNum) return compareNumeric(a, b);
  if (aNum) return -1;
  if (bNum) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareSemver(a, b) {
  const ma = SEMVER.exec(a);
  const mb = SEMVER.exec(b);
  if (!ma || !mb) throw new TypeError(`not a semver version: ${!ma ? a : b}`);
  for (let i = 1; i <= 3; i++) {
    const c = compareNumeric(ma[i], mb[i]);
    if (c !== 0) return c;
  }
  const pa = ma[4];
  const pb = mb[4];
  if (pa === undefined && pb === undefined) return 0;
  if (pa === undefined) return 1;
  if (pb === undefined) return -1;
  const ia = pa.split(".");
  const ib = pb.split(".");
  const n = Math.min(ia.length, ib.length);
  for (let i = 0; i < n; i++) {
    const c = compareIdentifier(ia[i], ib[i]);
    if (c !== 0) return c;
  }
  return ia.length - ib.length;
}

export function readJson(path) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return { ok: false, reason: "is missing" };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, reason: "is not valid JSON" };
  }
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function hasExactKeys(obj, keys) {
  const actual = Object.keys(obj).sort();
  const wanted = [...keys].sort();
  return actual.length === wanted.length && actual.every((k, i) => k === wanted[i]);
}

// The single definition of the History_File format, shared by both scripts.
export function checkHistory(value) {
  if (!isPlainObject(value)) return ["must be a JSON object"];
  const rules = [];
  if (!hasExactKeys(value, ["versions", "deadReasons"])) {
    rules.push("must have exactly the keys versions and deadReasons");
  }
  if (!Array.isArray(value.versions)) {
    rules.push("versions must be an array");
  } else {
    value.versions.forEach((item, i) => {
      if (!isPlainObject(item) || !hasExactKeys(item, ["version", "fixes"])) {
        rules.push(`versions[${i}] must have exactly the keys version and fixes`);
        if (!isPlainObject(item)) return;
      }
      if (!isSemver(item.version)) {
        rules.push(`versions[${i}].version must be a semver version`);
      }
      if (typeof item.fixes !== "string" || item.fixes === "") {
        rules.push(`versions[${i}].fixes must be a non-empty string`);
      }
    });
  }
  if (!Array.isArray(value.deadReasons)) {
    rules.push("deadReasons must be an array");
  }
  return rules;
}

export function failureLine(file, rule) {
  return `${file}: ${rule}`;
}

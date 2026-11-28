// End-to-end test: runs the real scripts against copies of the committed fixture.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const lichDir = resolve(repoRoot, process.env.LICH_DIR ?? "../lich");
const corePath = resolve(lichDir, "packages/core/dist/index.js");
const checkScript = join(repoRoot, "scripts/check-revival.mjs");
const catalogueScript = join(repoRoot, "scripts/build-catalogue.mjs");
const childEnv = {
  ...process.env,
  LICH_DIR: lichDir,
  GITHUB_REPOSITORY: "VarnikaBajpai4/lich-afterlife",
};

const work = mkdtempSync(join(tmpdir(), "afterlife-e2e-"));
after(() => rmSync(work, { recursive: true, force: true }));

function run(script, args, cwd) {
  return spawnSync(process.execPath, [script, ...args], { cwd, env: childEnv, encoding: "utf8" });
}

const EXPECTED_INDEX = `{
  "formatVersion": 1,
  "items": [
    {
      "alive": true,
      "entry": "catalogue/entries/fake-pkg.json",
      "latestVersion": "1.0.0",
      "original": "fake-pkg",
      "revival": "@lich-afterlife/fake-pkg"
    }
  ]
}
`;

const EXPECTED_ENTRY = `{
  "alive": true,
  "deadReasons": [
    {
      "kind": "deprecated",
      "versions": [
        {
          "message": "fake-pkg is no longer maintained",
          "version": "0.9.0"
        }
      ]
    }
  ],
  "formatVersion": 1,
  "lastCheckedAt": "2025-01-01T00:00:00.000Z",
  "original": "fake-pkg",
  "passingProjects": 1,
  "revival": "@lich-afterlife/fake-pkg",
  "versions": [
    {
      "fixes": "0.9.0",
      "proofReport": "revivals/fake-pkg/proof/1.0.0.json",
      "version": "1.0.0"
    }
  ]
}
`;

test("check, catalogue and publish dry run on the fixture", { timeout: 120_000 }, async () => {
  let core;
  try {
    core = await import(pathToFileURL(corePath).href);
  } catch {
    assert.fail(
      `cannot load @lich/core from ${corePath}: build it with npx tsc -b packages/core/tsconfig.build.json`,
    );
  }

  const fixtures = join(repoRoot, "test/fixtures");
  const good = join(work, "good");
  const broken = join(work, "broken");
  cpSync(fixtures, good, { recursive: true });
  cpSync(fixtures, broken, { recursive: true });
  const brokenProof = join(broken, "revivals/fake-pkg/proof/1.0.0.json");
  const proof = JSON.parse(readFileSync(brokenProof, "utf8"));
  proof.verdict = "fail";
  writeFileSync(brokenProof, JSON.stringify(proof, null, 2) + "\n");

  const okCheck = run(checkScript, ["fake-pkg"], good);
  assert.equal(okCheck.status, 0, okCheck.stderr);

  const badCheck = run(checkScript, ["fake-pkg"], broken);
  assert.equal(badCheck.status, 1, badCheck.stderr);
  assert.ok(badCheck.stderr.includes("revivals/fake-pkg/proof/1.0.0.json"), badCheck.stderr);

  const stale = join(good, "catalogue/entries/stale-pkg.json");
  mkdirSync(dirname(stale), { recursive: true });
  writeFileSync(stale, "{}");

  const indexFile = join(good, "catalogue/index.json");
  const entryFile = join(good, "catalogue/entries/fake-pkg.json");
  const reads = [];
  for (let i = 0; i < 2; i++) {
    const res = run(catalogueScript, [], good);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(existsSync(stale), false);
    reads.push({ index: readFileSync(indexFile), entry: readFileSync(entryFile) });
  }
  assert.ok(reads[0].index.equals(reads[1].index), "index.json changed between runs");
  assert.ok(reads[0].entry.equals(reads[1].entry), "fake-pkg.json changed between runs");

  const indexText = reads[1].index.toString("utf8");
  const entryText = reads[1].entry.toString("utf8");
  assert.equal(indexText, EXPECTED_INDEX);
  assert.equal(entryText, EXPECTED_ENTRY);

  const index = JSON.parse(indexText);
  const entry = JSON.parse(entryText);
  assert.equal(core.validateCatalogueIndex(index).valid, true);
  assert.equal(core.validateCatalogueEntry(entry).valid, true);

  assert.equal(index.formatVersion, 1);
  assert.equal(index.items.length, 1);
  assert.equal(index.items[0].original, "fake-pkg");
  assert.equal(index.items[0].revival, "@lich-afterlife/fake-pkg");
  assert.equal(index.items[0].latestVersion, "1.0.0");
  assert.equal(index.items[0].alive, true);
  assert.equal(index.items[0].entry, "catalogue/entries/fake-pkg.json");

  assert.equal(entry.formatVersion, 1);
  assert.equal(entry.original, "fake-pkg");
  assert.equal(entry.revival, "@lich-afterlife/fake-pkg");
  assert.equal(entry.versions.length, 1);
  assert.equal(entry.versions[0].version, "1.0.0");
  assert.equal(entry.versions[0].fixes, "0.9.0");
  assert.equal(entry.versions[0].proofReport, "revivals/fake-pkg/proof/1.0.0.json");
  assert.equal(entry.deadReasons.length, 1);
  assert.equal(entry.deadReasons[0].kind, "deprecated");
  assert.equal(entry.deadReasons[0].versions.length, 1);
  assert.equal(entry.deadReasons[0].versions[0].version, "0.9.0");
  assert.equal(entry.deadReasons[0].versions[0].message, "fake-pkg is no longer maintained");
  assert.equal(entry.alive, true);
  assert.equal(entry.passingProjects, 1);
  assert.equal(entry.lastCheckedAt, "2025-01-01T00:00:00.000Z");

  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const dry = spawnSync(npm, ["publish", "--dry-run"], {
    cwd: join(good, "revivals/fake-pkg/source"),
    env: childEnv,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  assert.equal(dry.status, 0, dry.stderr);
});

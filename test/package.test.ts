import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

interface PackageJson {
  exports?: Record<string, string>;
  files?: string[];
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
}

const pkg = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
) as PackageJson;

test("declares the compiled plugin export and SDK dependency", () => {
  assert.equal(pkg.exports?.["."], "./dist/src/plugin.js");
  assert.equal(pkg.dependencies?.["@opencode/plugin"], "2.6.4");
  assert.ok(pkg.files?.includes("dist/src"));
});

test("avoids lifecycle script names that trigger git dependency preparation", () => {
  const triggering = ["build", "install", "postinstall", "preinstall", "prepack", "prepare"];
  const present = Object.keys(pkg.scripts ?? {}).filter((name) => triggering.includes(name));
  assert.deepEqual(present, []);
});

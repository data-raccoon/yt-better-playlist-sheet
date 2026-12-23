// Dependency-free smoke test for the YT Lists extension.
// Run: node tests/smoke.test.mjs
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const ext = join(dirname(fileURLToPath(import.meta.url)), "..", "extension");
const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
const content = readFileSync(join(ext, "content.js"), "utf8");

// Manifest sanity
assert.equal(manifest.manifest_version, 3, "MV3 required");
assert.ok(manifest.key && manifest.key.length > 100, "fixed extension key present");
assert.ok(manifest.version, "version present");
for (const size of ["16", "48", "128"]) {
  assert.ok(manifest.icons?.[size], `icon ${size} declared`);
  assert.ok(existsSync(join(ext, manifest.icons[size])), `icon ${size} exists on disk`);
}
assert.deepEqual(manifest.permissions ?? [], [], "no permissions beyond host matches");
assert.ok(
  manifest.content_scripts?.[0]?.js?.includes("content.js"),
  "content script wired"
);
assert.ok(
  manifest.content_scripts[0].matches.some((m) => m.includes("youtube.com")),
  "runs on youtube.com"
);

// Content script essentials
for (const needle of [
  "ytl-filter",
  "ytd-add-to-playlist-renderer",
  "ytl-sortbar",
  "ytl-badge",
  "__ytlContentLoaded",
  "MutationObserver",
]) {
  assert.ok(content.includes(needle), `content.js contains ${needle}`);
}

// No accidental secrets or debug leftovers
const gitignore = readFileSync(join(ext, "..", ".gitignore"), "utf8");
assert.ok(gitignore.includes("extension/private-key.pem"), "private key is gitignored");
assert.ok(!content.includes("console.log"), "no console.log in content script");

// Human-in-the-loop QA must exist and be wired into the release process
const rootDir = join(ext, "..");
const qa = readFileSync(join(rootDir, "QA.md"), "utf8");
const readme = readFileSync(join(rootDir, "README.md"), "utf8");
assert.ok(qa.includes("Sign-off log"), "QA.md has a sign-off log");
assert.ok(qa.includes("Pass/Fail"), "QA.md has pass/fail checklist items");
assert.ok(/QA\.md/.test(readme), "README links the manual QA checklist");
assert.ok(/human-in-the-loop/i.test(readme), "README documents the human QA step");

console.log("smoke test: all assertions passed");

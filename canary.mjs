// YT Better Playlist Sheet canary — autodetects YouTube layout changes.
//
// Fetches public YouTube pages, extracts custom-element markers (ytd-*, yt-*),
// and diffs them against the committed baseline (canary-baseline.json).
// Exits 1 and logs ALERT when baseline markers disappear — that means YouTube
// changed its markup and QA.md should be re-run.
//
// Usage:
//   node canary.mjs            check against baseline
//   node canary.mjs --update   regenerate the baseline (review the diff!)
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from "node:fs";
import { get } from "node:https";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)));
const BASELINE = join(root, "canary-baseline.json");
const LOG = join(root, "work", "canary-log.jsonl");

export const PAGES = [
  ["home", "https://www.youtube.com/"],
  ["watch", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
  ["shorts", "https://www.youtube.com/shorts/"],
];

const MARKER_RE = /\b(?:ytd|yt)-[a-z0-9]+(?:-[a-z0-9]+)*\b/g;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0";

export function extractMarkers(html) {
  return [...new Set(html.match(MARKER_RE) ?? [])].sort();
}

export function diffMarkers(baselineMarkers, currentMarkers) {
  const current = new Set(currentMarkers);
  const base = new Set(baselineMarkers);
  return {
    missing: [...base].filter((m) => !current.has(m)),
    added: [...current].filter((m) => !base.has(m)),
  };
}

// node:https (not fetch/undici): YouTube response headers exceed undici's
// default maxHeaderSize, so raise it explicitly.
function fetchPage(url) {
  return new Promise((resolve, reject) => {
    get(
      url,
      {
        maxHeaderSize: 1024 * 1024,
        headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9" },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          resolve(fetchPage(new URL(res.headers.location, url).href));
          return;
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => resolve({ status: res.statusCode, body }));
      }
    ).on("error", reject);
  });
}

async function fetchMarkers() {
  const all = new Set();
  const pages = {};
  for (const [name, url] of PAGES) {
    const { status, body } = await fetchPage(url);
    const markers = extractMarkers(body);
    pages[name] = { status, markers: markers.length };
    for (const m of markers) all.add(m);
  }
  return { markers: [...all].sort(), pages };
}

async function main() {
  const update = process.argv.includes("--update");
  const { markers, pages } = await fetchMarkers();
  mkdirSync(join(root, "work"), { recursive: true });

  if (update) {
    writeFileSync(
      BASELINE,
      JSON.stringify({ generatedAt: new Date().toISOString(), pages, markers }, null, 2) + "\n"
    );
    console.log(`baseline updated: ${markers.length} markers from ${Object.keys(pages).length} pages`);
    return;
  }

  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  const { missing, added } = diffMarkers(baseline.markers, markers);
  const entry = {
    at: new Date().toISOString(),
    pages,
    missing,
    added,
    alert: missing.length > 0,
  };
  appendFileSync(LOG, JSON.stringify(entry) + "\n");

  if (missing.length > 0) {
    console.log(`ALERT: ${missing.length} baseline markers missing — YouTube layout changed.`);
    console.log("Missing:", missing.join(", "));
    console.log("Run QA.md against the current build, then `node canary.mjs --update`.");
    process.exit(1);
  }
  console.log(`OK: all ${baseline.markers.length} baseline markers present (${added.length} new markers seen).`);
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) main();

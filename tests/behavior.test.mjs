// Behavioral tests: run the real content.js against a simulated YouTube DOM
// (jsdom) and assert the README's public claims. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ext = join(root, "extension");
const contentJs = readFileSync(join(ext, "content.js"), "utf8");
const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
const readme = readFileSync(join(root, "README.md"), "utf8");
const packagePs1 = readFileSync(join(root, "package.ps1"), "utf8");
const gitignore = readFileSync(join(root, ".gitignore"), "utf8");

const shown = (el) => el.ownerDocument.defaultView.getComputedStyle(el).display !== "none";
const tick = () => new Promise((r) => setTimeout(r, 0));

function makeDom(bodyHtml, url) {
  const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body>${bodyHtml}</body></html>`, {
    url,
    runScripts: "outside-only",
  });
  dom.window.eval(contentJs);
  return dom;
}

const DIALOG_HTML = `
  <ytd-add-to-playlist-renderer>
    <ytd-playlist-row-renderer>Rock Classics</ytd-playlist-row-renderer>
    <ytd-playlist-row-renderer>Jazz</ytd-playlist-row-renderer>
  </ytd-add-to-playlist-renderer>`;

test("save dialog gets a searchable filter that hides non-matching rows", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML("beforeend", DIALOG_HTML);
  await tick();

  const dialog = doc.querySelector("ytd-add-to-playlist-renderer");
  const input = dialog.querySelector("input.ytl-filter");
  assert.ok(input, "filter input injected");

  input.value = "rock";
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  const rows = dialog.querySelectorAll("ytd-playlist-row-renderer");
  assert.ok(shown(rows[0]), "matching row stays visible");
  assert.ok(!shown(rows[1]), "non-matching row hidden");
  dom.window.close();
});

test("generic detection: role=dialog with playlist text gets the filter even without legacy tags", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<div role="dialog">Save to playlist
      <div role="menuitem"><span role="checkbox"></span>Rock Classics</div>
      <div role="menuitem"><span role="checkbox"></span>Jazz</div>
    </div>`
  );
  await tick();
  const dialog = doc.querySelector('[role="dialog"]');
  const input = dialog.querySelector("input.ytl-filter");
  assert.ok(input, "filter injected into generic dialog");
  input.value = "jazz";
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  const items = dialog.querySelectorAll('[role="menuitem"]');
  assert.ok(!shown(items[0]), "Rock hidden");
  assert.ok(shown(items[1]), "Jazz visible");
  dom.window.close();
});

test("2026 sheet UI: yt-sheet-view-model with toggleable rows gets the filter", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<ytd-popup-container><tp-yt-iron-dropdown><yt-sheet-view-model>
      <yt-panel-header-view-model aria-label="Save video to..."></yt-panel-header-view-model>
      <yt-list-view-model class="ytListViewModelHost">
        <toggleable-list-item-view-model><span class="ytListItemViewModelTitle">Rock Classics</span></toggleable-list-item-view-model>
        <toggleable-list-item-view-model><span class="ytListItemViewModelTitle">Jazz</span></toggleable-list-item-view-model>
      </yt-list-view-model>
    </yt-sheet-view-model></tp-yt-iron-dropdown></ytd-popup-container>`
  );
  await tick();
  const sheet = doc.querySelector("yt-sheet-view-model");
  const input = sheet.querySelector("input.ytl-filter");
  assert.ok(input, "filter injected into the 2026 sheet");
  input.value = "rock";
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  const rows = sheet.querySelectorAll("toggleable-list-item-view-model");
  assert.ok(shown(rows[0]), "Rock visible");
  assert.ok(!shown(rows[1]), "Jazz hidden");
  dom.window.close();
});

test("duplicate filter inputs in a cloned sheet are removed", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  // Dialog arrives with two filter inputs (e.g. YouTube cloned the sheet
  // after our first injection).
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<ytd-add-to-playlist-renderer>
      <input class="ytl-filter" id="a">
      <input class="ytl-filter" id="b">
      <ytd-playlist-row-renderer>Rock</ytd-playlist-row-renderer>
    </ytd-add-to-playlist-renderer>`
  );
  await tick();
  await tick();
  const inputs = doc.querySelectorAll("input.ytl-filter");
  assert.equal(inputs.length, 1, "exactly one filter input remains");
  assert.equal(inputs[0].id, "a", "the original input is kept");
  dom.window.close();
});

test("the '...' overflow menu (Save entry, no rows) does NOT get a filter", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<div role="dialog" aria-label="More actions">
      <div role="menuitem">Share</div>
      <div role="menuitem">Save to playlist</div>
      <div role="menuitem">Report</div>
    </div>`
  );
  await tick();
  await tick();
  assert.equal(doc.querySelectorAll("input.ytl-filter").length, 0,
    "no filter injected into a menu without playlist rows");
  dom.window.close();
});

test("the '...' menu as a 2026 sheet (list items, no toggles) does NOT get a filter", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<ytd-popup-container><tp-yt-iron-dropdown><yt-sheet-view-model>
      <yt-list-view-model class="ytListViewModelHost">
        <yt-list-item-view-model>Share</yt-list-item-view-model>
        <yt-list-item-view-model>Save to playlist</yt-list-item-view-model>
        <yt-list-item-view-model>Report</yt-list-item-view-model>
      </yt-list-view-model>
    </yt-sheet-view-model></tp-yt-iron-dropdown></ytd-popup-container>`
  );
  await tick();
  await tick();
  assert.equal(doc.querySelectorAll("input.ytl-filter").length, 0,
    "no filter in a sheet without toggleable rows");
  dom.window.close();
});

test("save sheet detected by header even before its rows render", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  // Sheet shell + Save header first, rows arrive later (lazy render).
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<ytd-popup-container><tp-yt-iron-dropdown><yt-sheet-view-model>
      <yt-panel-header-view-model aria-label="Save video to..."></yt-panel-header-view-model>
      <yt-list-view-model class="ytListViewModelHost"></yt-list-view-model>
    </yt-sheet-view-model></tp-yt-iron-dropdown></ytd-popup-container>`
  );
  await tick();
  const sheet = doc.querySelector("yt-sheet-view-model");
  assert.ok(sheet.querySelector("input.ytl-filter"), "filter injected from header alone");
  // Rows arrive later -> filter applies to them.
  sheet.querySelector("yt-list-view-model").insertAdjacentHTML(
    "beforeend",
    `<toggleable-list-item-view-model>Rock</toggleable-list-item-view-model>
     <toggleable-list-item-view-model>Jazz</toggleable-list-item-view-model>`
  );
  await tick();
  const input = sheet.querySelector("input.ytl-filter");
  input.value = "jazz";
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  const rows = sheet.querySelectorAll("toggleable-list-item-view-model");
  assert.ok(!shown(rows[0]));
  assert.ok(shown(rows[1]));
  dom.window.close();
});

test("ticking and closing are left to YouTube: no row changes, no re-open, no toast", async () => {
  const dom = makeDom(`<button aria-label="Save to playlist">Save</button>`, "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  let saveClicks = 0;
  let rowEvents = 0;
  const save = doc.querySelector("button");
  save.addEventListener("click", () => saveClicks++);
  save.click();
  doc.body.insertAdjacentHTML("beforeend", DIALOG_HTML);
  await tick();
  const dialog = doc.querySelector("ytd-add-to-playlist-renderer");
  const row = dialog.querySelector("ytd-playlist-row-renderer");
  const before = row.outerHTML;
  for (const type of ["pointerdown", "click"]) {
    doc.addEventListener(type, () => rowEvents++);
    row.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true, cancelable: true }));
  }
  assert.equal(rowEvents, 2, "row events reach YouTube");
  assert.equal(row.outerHTML, before, "row untouched by the extension");
  dialog.remove(); // YouTube closes the sheet
  await new Promise((r) => setTimeout(r, 3500)); // 2.x re-opened after 1.5 s and warned after 3 s
  assert.equal(saveClicks, 1, "Save never re-clicked");
  assert.equal(doc.querySelector(".ytl-toast"), null, "no toast");
  dom.window.close();
});

test("playlist overview is left untouched", async () => {
  const dom = makeDom(
    `<div id="contents"><ytd-playlist-renderer><ytd-menu-renderer></ytd-menu-renderer>Mine</ytd-playlist-renderer></div>`,
    "https://www.youtube.com/playlists"
  );
  const body = dom.window.document.body;
  const before = body.innerHTML;
  body.append(dom.window.document.createElement("p"));
  await tick();
  assert.equal(body.innerHTML, before + "<p></p>");
  dom.window.close();
});

test("clearing the search keeps rows YouTube itself hid hidden", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML("beforeend", DIALOG_HTML);
  const rows = doc.querySelectorAll("ytd-playlist-row-renderer");
  rows[1].style.display = "none";
  await tick();
  const input = doc.querySelector("input.ytl-filter");
  for (const value of ["rock", ""]) {
    input.value = value;
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  }
  assert.ok(shown(rows[0]));
  assert.ok(!shown(rows[1]), "still hidden by YouTube");
  dom.window.close();
});

test("typing is kept from YouTube shortcuts; Escape and Tab pass through", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML("beforeend", DIALOG_HTML);
  await tick();
  const seen = [];
  doc.addEventListener("keydown", (e) => seen.push(e.key));
  for (const key of ["f", "k", "Escape", "Tab"]) {
    doc.querySelector("input.ytl-filter").dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key, bubbles: true })
    );
  }
  assert.deepEqual(seen, ["Escape", "Tab"]);
  dom.window.close();
});

test("search box appears as soon as a pre-filled hidden popup is revealed, every time", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<ytd-popup-container><tp-yt-iron-dropdown style="display: none"><yt-sheet-view-model>
      <toggleable-list-item-view-model>Rock</toggleable-list-item-view-model>
    </yt-sheet-view-model></tp-yt-iron-dropdown></ytd-popup-container>`
  );
  await tick();
  const dropdown = doc.querySelector("tp-yt-iron-dropdown");
  for (let i = 0; i < 2; i++) {
    dropdown.style.display = ""; // revealed by style alone, no nodes added
    await tick();
    const input = doc.querySelector("input.ytl-filter");
    assert.ok(input, `search box present on opening ${i + 1}`);
    assert.equal(input.value, "", "starts empty");
    input.value = "zzz";
    dropdown.style.display = "none";
    await tick();
  }
  dom.window.close();
});

test("a sheet reused for another menu loses the search box and row hiding", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<yt-sheet-view-model><toggleable-list-item-view-model><yt-list-item-view-model>Rock</yt-list-item-view-model></toggleable-list-item-view-model></yt-sheet-view-model>`
  );
  await tick();
  const input = doc.querySelector("input.ytl-filter");
  input.value = "zzz";
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  const row = doc.querySelector("toggleable-list-item-view-model");
  assert.ok(!shown(row));
  const parent = row.parentElement;
  row.remove();
  parent.insertAdjacentHTML("beforeend", "<yt-list-item-view-model data-ytl-hidden>Share</yt-list-item-view-model>");
  await tick();
  assert.equal(doc.querySelector("input.ytl-filter"), null);
  assert.ok(shown(doc.querySelector("yt-list-item-view-model")));
  dom.window.close();
});

test("canary marker extraction and diff detect changes", async () => {
  const { extractMarkers, diffMarkers } = await import("../canary.mjs");
  const html = `<ytd-app></ytd-app><yt-lockup-view-model></yt-lockup-view-model><ytd-app></ytd-app>`;
  assert.deepEqual(extractMarkers(html), ["yt-lockup-view-model", "ytd-app"]);
  const { missing, added } = diffMarkers(["ytd-app", "ytd-old-thing"], ["ytd-app", "yt-new-thing"]);
  assert.deepEqual(missing, ["ytd-old-thing"], "missing marker = YouTube removed it");
  assert.deepEqual(added, ["yt-new-thing"], "added marker = YouTube introduced it");
});

test("README claim: extension makes no network requests", () => {
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(contentJs),
    "content.js contains no network API calls");
});

test("README claim: no permissions beyond youtube.com host matches", () => {
  assert.deepEqual(manifest.permissions ?? [], [], "no permissions");
  const hosts = [
    ...(manifest.host_permissions ?? []),
    ...manifest.content_scripts.flatMap((cs) => cs.matches),
  ];
  assert.ok(hosts.length > 0, "some host match declared");
  for (const h of hosts) assert.ok(h.includes("youtube.com"), `non-YouTube host: ${h}`);

});

test("README claim: release zip can never contain the private key", () => {
  assert.ok(!/Copy-Item.*private-key/i.test(packagePs1), "package.ps1 never copies the key");
  assert.ok(gitignore.includes("extension/private-key.pem"), "key gitignored");
  assert.ok(gitignore.includes("dist/"), "dist output gitignored");

});

test("README claim: stability disclaimer is published", () => {
  assert.ok(/Stability disclaimer/.test(readme), "disclaimer section present");
  assert.ok(/silently break/i.test(readme), "breakage caveat stated");

});

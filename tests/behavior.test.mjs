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
  assert.equal(rows[0].style.display, "", "matching row stays visible");
  assert.equal(rows[1].style.display, "none", "non-matching row hidden");
  dom.window.close();
});

test("row click flips the icon locally, passes the event to YouTube, makes no API call", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=VID123");
  let fetchCalls = 0;
  dom.window.fetch = async () => { fetchCalls++; return { ok: true }; };
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<ytd-add-to-playlist-renderer>
      <ytd-playlist-row-renderer><a href="https://www.youtube.com/playlist?list=PL1">Rock</a></ytd-playlist-row-renderer>
    </ytd-add-to-playlist-renderer>`
  );
  await tick();
  const dialog = doc.querySelector("ytd-add-to-playlist-renderer");
  const row = dialog.querySelector("ytd-playlist-row-renderer");
  let reachedDocument = false;
  doc.addEventListener("click", () => (reachedDocument = true));

  row.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await tick();
  assert.ok(row.classList.contains("ytl-checked"), "icon flipped locally at once");
  assert.equal(row.getAttribute("aria-checked"), "true");
  assert.ok(reachedDocument, "event NOT swallowed — YouTube handles the toggle natively");
  assert.equal(fetchCalls, 0, "no API call from the extension");

  row.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await tick();
  assert.ok(!row.classList.contains("ytl-checked"), "second click flips back (next action = opposite)");
  assert.ok(dialog.isConnected, "sheet stays open in this simulation");
  dom.window.close();
});

test("overview no longer injects a sort control (YouTube has native sort)", async () => {
  const dom = makeDom(
    `<div id="contents">
      <ytd-playlist-renderer><a id="video-title" title="Beta">Beta</a> 12 videos</ytd-playlist-renderer>
      <ytd-playlist-renderer><a id="video-title" title="Alpha">Alpha</a> 5 videos</ytd-playlist-renderer>
    </div>`,
    "https://www.youtube.com/playlists"
  );
  const doc = dom.window.document;
  await tick();

  const bar = doc.querySelector(".ytl-sortbar");
  assert.ok(bar, "toolbar injected (for Show filter)");
  const selects = bar.querySelectorAll("select");
  assert.equal(selects.length, 1, "exactly one select: Show only, no Sort");
  const options = Array.from(selects[0].options).map((o) => o.value);
  assert.deepEqual(options, ["all", "own", "subscribed"]);
  const titles = () =>
    Array.from(doc.querySelectorAll("ytd-playlist-renderer a#video-title")).map((a) =>
      a.getAttribute("title")
    );
  assert.deepEqual(titles(), ["Beta", "Alpha"], "YouTube's own order untouched");
  dom.window.close();
});

test("tiles are badged own/subscribed and the Show filter hides others", async () => {
  const dom = makeDom(
    `<div id="contents">
      <ytd-playlist-renderer><ytd-menu-renderer></ytd-menu-renderer><a id="video-title" title="Mine">Mine</a> 3 videos</ytd-playlist-renderer>
      <ytd-playlist-renderer><a id="video-title" title="Theirs">Theirs</a> 9 videos</ytd-playlist-renderer>
    </div>`,
    "https://www.youtube.com/playlists"
  );
  const doc = dom.window.document;
  await tick();

  const [own, sub] = doc.querySelectorAll("ytd-playlist-renderer");
  assert.ok(own.classList.contains("ytl-own"), "tile with menu = own");
  assert.equal(own.querySelector(".ytl-badge").textContent, "own");
  assert.ok(sub.classList.contains("ytl-sub"), "tile without menu = subscribed");
  assert.equal(sub.querySelector(".ytl-badge").textContent, "subscribed");

  const showSelect = doc.querySelectorAll(".ytl-sortbar select")[0];
  showSelect.value = "own";
  showSelect.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  assert.equal(own.style.display, "", "own tile visible");
  assert.equal(sub.style.display, "none", "subscribed tile hidden");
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
  assert.equal(items[0].style.display, "none", "Rock hidden");
  assert.equal(items[1].style.display, "", "Jazz visible");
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
  assert.equal(rows[0].style.display, "", "Rock visible");
  assert.equal(rows[1].style.display, "none", "Jazz hidden");
  dom.window.close();
});

test("pointerdown flips once; the follow-up click does not double-flip", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=VID123");
  const doc = dom.window.document;
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<ytd-add-to-playlist-renderer>
      <ytd-playlist-row-renderer><a href="https://www.youtube.com/playlist?list=PL9">Rock</a></ytd-playlist-row-renderer>
    </ytd-add-to-playlist-renderer>`
  );
  await tick();
  const dialog = doc.querySelector("ytd-add-to-playlist-renderer");
  const row = doc.querySelector("ytd-playlist-row-renderer");
  row.dispatchEvent(new dom.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
  assert.ok(row.classList.contains("ytl-checked"), "flipped on pointerdown");
  row.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  await tick();
  assert.ok(row.classList.contains("ytl-checked"), "click did not flip back (no double toggle)");
  assert.ok(dialog.isConnected, "sheet stays open");
  dom.window.close();
});

test("re-open re-clicks the exact Save element the user used (even if aria-label is on a wrapper)", async () => {
  const dom = makeDom(
    `<yt-button-shape aria-label="Save to playlist"><button>Save</button></yt-button-shape>`,
    "https://www.youtube.com/watch?v=VID123"
  );
  const doc = dom.window.document;
  let saveClicks = 0;
  doc.querySelector("button").addEventListener("click", () => saveClicks++);
  // User clicks the wrapper (aria-label lives on yt-button-shape, not the button).
  doc.querySelector("yt-button-shape").dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  doc.body.insertAdjacentHTML("beforeend", DIALOG_HTML);
  await tick();
  const dialog = doc.querySelector("ytd-add-to-playlist-renderer");
  dialog.querySelector("ytd-playlist-row-renderer").dispatchEvent(
    new dom.window.MouseEvent("click", { bubbles: true, cancelable: true })
  );
  dialog.remove();
  await new Promise((r) => setTimeout(r, 2600));
  assert.ok(saveClicks >= 1, "remembered Save element was re-clicked");
  dom.window.close();
});

test("if YouTube closes the sheet after a toggle, Save is re-clicked after the delay", async () => {
  const dom = makeDom(`<button aria-label="Save to playlist">Save</button>`, "https://www.youtube.com/watch?v=VID123");
  const doc = dom.window.document;
  let saveClicks = 0;
  doc.querySelector("button").addEventListener("click", () => saveClicks++);
  doc.body.insertAdjacentHTML("beforeend", DIALOG_HTML);
  await tick();
  const dialog = doc.querySelector("ytd-add-to-playlist-renderer");
  const row = dialog.querySelector("ytd-playlist-row-renderer");
  row.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  dialog.remove(); // YouTube closed the sheet
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(saveClicks, 0, "no instant re-open — YT needs time to register");
  await new Promise((r) => setTimeout(r, 2200));
  assert.ok(saveClicks >= 1, "Save re-clicked after the delay to re-open (poller caught the close)");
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
  assert.equal(rows[0].style.display, "none");
  assert.equal(rows[1].style.display, "");
  dom.window.close();
});

test("self-diagnostic warns when Save is clicked but no dialog is detected", async () => {
  const dom = makeDom(`<button aria-label="Save to playlist">Save</button>`, "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  await tick();
  doc.querySelector("button").dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 3200));
  const toast = doc.querySelector(".ytl-toast");
  assert.ok(toast, "toast shown for undetected dialog");
  assert.ok(/save-dialog detection/.test(toast.textContent));
  dom.window.close();
});

test("self-diagnostic warns when the save dialog has no recognizable rows", async () => {
  const dom = makeDom("", "https://www.youtube.com/watch?v=x");
  const doc = dom.window.document;
  // Dialog exists but its rows use unknown markup -> layout changed.
  doc.body.insertAdjacentHTML(
    "beforeend",
    `<ytd-add-to-playlist-renderer><div>something new</div></ytd-add-to-playlist-renderer>`
  );
  await tick();
  assert.ok(!doc.querySelector(".ytl-toast"), "no warning yet — rows may still be rendering");
  await new Promise((r) => setTimeout(r, 5200));
  const toast = doc.querySelector(".ytl-toast");
  assert.ok(toast, "warning toast shown after the re-check delay");
  assert.ok(/save-dialog filter/.test(toast.textContent), "toast names the broken feature");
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

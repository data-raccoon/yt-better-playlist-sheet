# YT Lists

Better organization for YouTube videos. YouTube's native "Save to playlist"
dialog forces you to scroll the full, recently-touched-first playlist list,
and it closes as soon as you tick a checkbox. This initiative patches that
widget in Microsoft Edge and will grow into a local list store that can be
mirrored back to YouTube.

## Current state

A Manifest V3 browser extension (`extension/`) with a single content script
that runs on `youtube.com` and provides:

1. **Searchable save widget** — a filter input is injected at the top of the
   "Save to…" dialog; typing hides playlist rows whose title doesn't match.
   Detection targets the current bottom-sheet save UI since 1.3.0
   (`yt-sheet-view-model` → `yt-list-view-model` → `toggleable-list-item-view-model`,
   inside `ytd-popup-container > tp-yt-iron-dropdown`), with legacy
   `ytd-add-to-playlist-renderer` and generic `role="dialog"` fallbacks — so
   tag renames by YouTube don't silently kill it. If clicking **Save**
   produces no detectable dialog, a red toast + `console.warn` says so.
2. **Instant local checkmark + stay-open** — since 2.1.0 the extension is
   observe-only: it flips the checkmark locally on the first pointer/key event
   of a row interaction (the event still reaches YouTube, so its state stays
   correct), and if YouTube closes the sheet after a toggle, it re-opens it
   via the Save button after 1.5 s. The next click on a row flips the icon back
   (add ↔ remove).
3. **Own vs subscribed badges** — on `/playlists` each tile gets a badge
   ("own" in blue, "subscribed" in gray) and an injected **Show** dropdown can
   limit the grid to All / Own / Subscribed (persisted in `localStorage`).
   Classification is heuristic: a tile with an overflow menu
   (`ytd-menu-renderer`) counts as own, since YouTube only renders that menu
   for playlists you can manage. Sorting is intentionally not implemented —
   YouTube added native sorting on the overview (removed in 1.1.0).

Note on subscribed playlists: YouTube only allows adding videos to playlists you
own — foreign or subscribed playlists never appear as checkboxes in the Save
dialog and the Data API rejects writes to them. Locally stored lists (roadmap
below) will not have that restriction; only owned lists can be mirrored back
to YouTube.

Both behaviors are best-effort against YouTube's DOM: if YouTube renames its
custom elements, the script fails silently and the dialog works as before.

The extension is deliberately separate from the general `edge-cookie-bridge`
tool in the ai-tool-support repo: it needs no cookies, no native messaging,
and no extra permissions.

## Installation (Microsoft Edge)

1. Open `edge://extensions`.
2. Enable **Developer mode** (toggle at the bottom left).
3. Click **Load unpacked** and select the `extension/` folder of this
   initiative (or extract a release zip first).
4. Open any YouTube video, click **Save**, and use the filter box at the top
   of the dialog. Ticking playlists keeps the dialog open.
5. Open `youtube.com/playlists` and use the **Show** dropdown above the grid
   (sorting is YouTube's own native control now).

## Public distribution

- **Release zip:** run `package.ps1` (PowerShell) to produce
  `dist/yt-lists-<version>.zip` containing only `manifest.json`,
  `content.js`, and `icons/` — never the private key.
- **Stable extension ID:** the manifest carries a fixed `key` (public part
  only). The matching private key (`extension/private-key.pem`) is gitignored
  and must never be published; it is only needed to sign a `.crx`.
- **License:** MIT, see `LICENSE`. Changelog in `CHANGELOG.md`.
- **Smoke test:** `node tests/smoke.test.mjs` validates the manifest, icons,
  permissions, and key markers in the content script.

## Testing — how each public claim is verified

Run `npm install` once, then `npm test` (Node's built-in test runner; jsdom is
the only dev dependency). Every claim in this README maps to a test:

| README claim | Test |
|---|---|
| Save dialog gets a searchable filter that hides non-matching rows | `behavior.test.mjs` — "save dialog gets a searchable filter…" (real `content.js` in a jsdom YouTube page) |
| Row click flips icon locally, event passes to YouTube, no API call; sheet re-opens if closed | `behavior.test.mjs` — "row click flips the icon locally…", "pointerdown flips once…", "if YouTube closes the sheet…" |
| Overview has no injected sort control (YouTube's native sort is used) | `behavior.test.mjs` — "overview no longer injects a sort control…" |
| Tiles are badged own/subscribed; Show filter hides the others | `behavior.test.mjs` — "tiles are badged own/subscribed…" |
| Extension makes no network requests | `behavior.test.mjs` — static scan for `fetch`/`XMLHttpRequest`/`sendBeacon`/`WebSocket`/`EventSource` |
| No permissions beyond `youtube.com` host matches | `behavior.test.mjs` + `smoke.test.mjs` — manifest assertions |
| Release zip can never contain the private key | `behavior.test.mjs` — `package.ps1` never copies it; `.gitignore` excludes it; `git check-ignore` verified manually |
| Stability disclaimer is published | `behavior.test.mjs` — README contains the disclaimer text |
| Manifest valid MV3, fixed key, icons on disk | `smoke.test.mjs` |

Not covered by automation (needs a live Edge + YouTube session, which changes
underneath us): actual rendering on real YouTube pages, and the
own/subscribed heuristic against current YouTube markup. Those are the claims
most likely to silently degrade — exactly what the disclaimer warns about.

### Autodetecting YouTube changes

Two layers, so a YouTube markup change is noticed without waiting for user
reports:

- **Runtime self-diagnostic (in the extension):** if the save dialog opens but
  contains no recognizable rows, or the playlist overview renders but its tiles
  are unknown, `content.js` shows a dismissible red toast naming the affected
  feature and logs a `console.warn`. Covered by `behavior.test.mjs`.
- **Repo canary:** `node canary.mjs` fetches public YouTube pages (home, watch,
  shorts), extracts all `ytd-*`/`yt-*` custom-element markers, and diffs them
  against the committed `canary-baseline.json`. Missing baseline markers →
  exit 1 + `ALERT`, appended to `work/canary-log.jsonl`. Re-baseline only after
  QA with `node canary.mjs --update`. A daily cron runs the check; on ALERT,
  re-run `QA.md` before updating the baseline.

### Stability disclaimer (please read before distributing)

This extension patches YouTube's live DOM. **YouTube can change its markup at
any time and silently break any feature here** — the filter box, the
stay-open behavior, sorting, or the own/subscribed badges. The script is built
to fail silently (every observer and listener is wrapped in `try/catch`), so a
breakage degrades to YouTube's default behavior instead of erroring, but it
cannot be prevented. Pin a version in the changelog when you publish.

### Release process (human-in-the-loop)

1. `npm test` — automated smoke + behavioral suite must be green.
2. Bump `version` in `extension/manifest.json` and `package.json`; add a
   `CHANGELOG.md` entry.
3. `.\package.ps1` — build `dist/yt-lists-<version>.zip`.
4. **Manual QA:** a human runs `QA.md` against the release zip in real Edge
   on live YouTube and fills in the sign-off log row (version, date, Edge
   version, result, notes). No release ships without a sign-off row.
5. Commit + tag the release.

### Privacy

The extension requests **no permissions** beyond running on `youtube.com`,
collects no data, makes **no network requests**, and stores only the
`localStorage` Show-filter preference in the browser.

## Files

```text
LICENSE                   MIT
CHANGELOG.md              version history
package.ps1               builds dist/yt-lists-<version>.zip
tests/smoke.test.mjs      node tests/smoke.test.mjs
extension/manifest.json   MV3 manifest, fixed key, icons, content script
extension/content.js      all four features, fail-silent
extension/icons/          16/48/128 px icons
```

## Roadmap

- Local list store (SQLite) outside YouTube, with export/import as a separate
  concern.
- Edge side panel for managing local lists (add current video, reorder, tags).
- Optional two-way mirror of selected lists to real YouTube playlists.

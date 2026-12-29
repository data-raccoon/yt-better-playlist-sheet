# YT Better Playlist Sheet

Adds a search box to YouTube's native "Save to playlist" dialog in Microsoft
Edge, so you don't have to scroll the full playlist list. It changes nothing
else.

## Current state

A Manifest V3 browser extension (`extension/`) with a single content script
that runs on `youtube.com`. It puts a search box at the top of the "Save to…"
dialog; typing hides playlist rows whose title doesn't match. Ticking, closing
and every other page behave exactly as YouTube ships them.

Detection targets the current bottom-sheet save UI (`yt-sheet-view-model` →
`yt-list-view-model` → `toggleable-list-item-view-model`, inside
`ytd-popup-container > tp-yt-iron-dropdown`), with legacy
`ytd-add-to-playlist-renderer` and generic `role="dialog"` fallbacks. This is
best-effort: if YouTube renames its elements, the search box stops appearing
and the dialog works as normal.

Versions before 3.0.0 also kept the dialog open after ticking and badged
playlists as own/subscribed; see `CHANGELOG.md`.

The extension is deliberately separate from the general `edge-cookie-bridge`
tool in the ai-tool-support repo: it needs no cookies, no native messaging,
and no extra permissions.

## Installation (Microsoft Edge)

1. Open `edge://extensions`.
2. Enable **Developer mode** (toggle at the bottom left).
3. Click **Load unpacked** and select the `extension/` folder of this
   repo (or extract a release zip first).
4. Open any YouTube video, click **Save**, and type in the search box at the
   top of the dialog.

After updating the files, click **Reload** on the extension in
`edge://extensions` and refresh open YouTube tabs.

## Public distribution

- **Release zip:** run `package.ps1` (PowerShell) to produce
  `dist/yt-better-playlist-sheet-<version>.zip` containing only `manifest.json`,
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
| Ticking and closing are left to YouTube | `behavior.test.mjs` — "ticking and closing are left to YouTube…" |
| Other pages are not changed | `behavior.test.mjs` — "playlist overview is left untouched" |
| Extension makes no network requests | `behavior.test.mjs` — static scan for `fetch`/`XMLHttpRequest`/`sendBeacon`/`WebSocket`/`EventSource` |
| No permissions beyond `youtube.com` host matches | `behavior.test.mjs` + `smoke.test.mjs` — manifest assertions |
| Release zip can never contain the private key | `behavior.test.mjs` — `package.ps1` never copies it; `.gitignore` excludes it; `git check-ignore` verified manually |
| Stability disclaimer is published | `behavior.test.mjs` — README contains the disclaimer text |
| Manifest valid MV3, fixed key, icons on disk | `smoke.test.mjs` |

Not covered by automation (needs a live Edge + YouTube session, which changes
underneath us): actual rendering on real YouTube pages. That is the claim most
likely to silently degrade — exactly what the disclaimer warns about.

### Autodetecting YouTube changes

The extension itself shows no warnings. A repo check notices markup changes:

- **Repo canary:** `node canary.mjs` fetches public YouTube pages (home, watch,
  shorts), extracts all `ytd-*`/`yt-*` custom-element markers, and diffs them
  against the committed `canary-baseline.json`. Missing baseline markers →
  exit 1 + `ALERT`, appended to `work/canary-log.jsonl`. Re-baseline only after
  QA with `node canary.mjs --update`. A daily cron runs the check; on ALERT,
  re-run `QA.md` before updating the baseline.

### Stability disclaimer (please read before distributing)

This extension patches YouTube's live DOM. **YouTube can change its markup at
any time and silently break the search box.** The script is built to fail
silently, so a breakage degrades to YouTube's default behavior instead of
erroring, but it
cannot be prevented. Pin a version in the changelog when you publish.

### Release process (human-in-the-loop)

1. `npm test` — automated smoke + behavioral suite must be green.
2. Bump `version` in `extension/manifest.json` and `package.json`; add a
   `CHANGELOG.md` entry.
3. `.\package.ps1` — build `dist/yt-better-playlist-sheet-<version>.zip`.
4. **Manual QA:** a human runs `QA.md` against the release zip in real Edge
   on live YouTube and fills in the sign-off log row (version, date, Edge
   version, result, notes). No release ships without a sign-off row.
5. Commit + tag the release.

### Privacy

The extension requests **no permissions** beyond running on `youtube.com`,
collects no data, makes **no network requests**, and stores nothing.

## Files

```text
LICENSE                   MIT
CHANGELOG.md              version history
package.ps1               builds dist/yt-better-playlist-sheet-<version>.zip
tests/smoke.test.mjs      node tests/smoke.test.mjs
extension/manifest.json   MV3 manifest, fixed key, icons, content script
extension/content.js      the search box, fail-silent
extension/icons/          16/48/128 px icons
```

## Roadmap

- Local list store (SQLite) outside YouTube, with export/import as a separate
  concern.
- Edge side panel for managing local lists (add current video, reorder, tags).
- Optional two-way mirror of selected lists to real YouTube playlists.

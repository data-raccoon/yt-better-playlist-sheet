# Manual QA — human-in-the-loop validation

Automated tests (`npm test`) verify the script against a *simulated* YouTube
DOM. They cannot see the real one. Every release must therefore also pass
this manual checklist in a real browser before publishing. One row per
release in the sign-off log at the bottom.

## Debug diagnostics (when behavior regresses)

The content script logs tagged `[yt-better-playlist-sheet]` lines to the page console and logs
its version on load. To collect them: on a YouTube tab open DevTools (F12) →
Console, filter for `[yt-better-playlist-sheet]`, then click Save and tick a playlist. Paste
the lines when reporting. Expected: `v<version> loaded` and nothing else.
If you see `v` lower than the released version, the extension was not reloaded
(edge://extensions → Reload).

## Autodetection inputs

Before starting, run `node canary.mjs` in the repo root. If it
prints ALERT, YouTube changed its markup since the last baseline — record the
missing markers in Notes and continue with the full checklist (not just the
changed area). After a green release, re-baseline with
`node canary.mjs --update`.

## Environment to record

- Edge version (`edge://version`)
- Extension ID (`edge://extensions` → Developer mode → Details) — must be
  stable across installs because of the fixed manifest `key`
- YouTube layout locale (e.g. `youtube.com` with language setting)
- Tester + date

## Checklist

Install from the **release zip** (extract `dist/yt-better-playlist-sheet-<version>.zip`,
Load unpacked the extracted folder), not from the repo, so the packaged
artifact is what gets validated.

| # | Area | Steps | Expected | Pass/Fail | Notes |
|---|---|---|---|---|---|
| 1 | Install | `edge://extensions` → Developer mode → Load unpacked → extracted extension folder | Extension loads, no errors, ID matches previous release | | |
| 2 | Save dialog filter | Open any video → Save | Filter input appears at top of dialog, autofocused (regardless of the dialog's tag name) | | |
| 3 | Save dialog filter | Type a string matching some playlists | Only matching rows visible; clearing restores all | | |
| 4 | Save dialog filter | Type while YouTube shortcuts would fire (e.g. `f`, `k`) | Page does not react; only the filter changes | | |
| 5 | Native ticking | Tick and untick playlists, with and without a search | Same as with the extension disabled (including whether the dialog closes) | | |
| 6 | Native ticking | Reload the video page afterwards | Saved state matches the ticks | | |
| 7 | Close | Close via X / Escape (also from the search box) / click outside | Dialog closes and stays closed | | |
| 8 | Other menus | Open the "…" menu, also right after using Save | No search box, no missing entries | | |
| 9 | Overview | `youtube.com/playlists` | No badges or extra controls | | |
| 10 | Privacy | DevTools → Network and Console on youtube.com | No requests from the extension; no console errors from it | | |
| 11 | SPA navigation | Navigate video → playlists → another video without reload, click Save | Search box appears, empty | | |

## Known-acceptable degradations

- If YouTube renames elements, affected features silently stop working — that
  is the documented stability disclaimer, not a QA failure, but it MUST be
  recorded in Notes and called out in the release notes.

## Sign-off log

| Version | Date | Tester | Edge version | Result (pass / pass-with-notes) | Notes |
|---|---|---|---|---|---|
| 1.0.0 | | | | | |
| 1.1.0 | | | | | |
| 1.2.0 | | | | | |

# Manual QA — human-in-the-loop validation

Automated tests (`npm test`) verify the script against a *simulated* YouTube
DOM. They cannot see the real one. Every release must therefore also pass
this manual checklist in a real browser before publishing. One row per
release in the sign-off log at the bottom.

## Debug diagnostics (when behavior regresses)

The content script logs tagged `[yt-lists]` lines to the page console and logs
its version on load. To collect them: on a YouTube tab open DevTools (F12) →
Console, filter for `[yt-lists]`, then click Save and tick a playlist. Paste
the lines when reporting. Expected on a healthy toggle: `v<version> loaded`,
`row toggle: flipped=true/false`, and if the sheet closed:
`sheet closed after toggle — scheduling re-open` then `re-open: saveBtn=true`.
If you see `v` lower than the released version, the extension was not reloaded
(edge://extensions → Reload).

## Autodetection inputs

Before starting, run `node canary.mjs` in the initiative directory. If it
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

Install from the **release zip** (extract `dist/yt-lists-<version>.zip`,
Load unpacked the extracted folder), not from the repo, so the packaged
artifact is what gets validated.

| # | Area | Steps | Expected | Pass/Fail | Notes |
|---|---|---|---|---|---|
| 1 | Install | `edge://extensions` → Developer mode → Load unpacked → extracted extension folder | Extension loads, no errors, ID matches previous release | | |
| 2 | Save dialog filter | Open any video → Save | Filter input appears at top of dialog, autofocused (regardless of the dialog's tag name) | | |
| 2a | Self-diagnostic | With the extension disabled or selectors broken, click Save | If no dialog is detected, a red toast appears naming the feature (this proves the warning works) | | |
| 3 | Save dialog filter | Type a string matching some playlists | Only matching rows visible; clearing restores all | | |
| 4 | Save dialog filter | Type while YouTube shortcuts would fire (e.g. `f`, `k`) | Page does not react; only the filter changes | | |
| 5 | Owned toggle | Tick a playlist checkbox | Checkmark flips instantly, sheet stays open (no close/re-open wait) | | |
| 6 | Owned toggle | Tick a second, third playlist quickly | Each flips instantly; sheet stays open; all applied | | |
| 7 | Owned toggle | Click a ticked playlist again | Checkmark clears (remove action sent) | | |
| 8 | Owned toggle | Reload the video page afterwards | Saved state on the server matches the ticks (no stale state) | | |
| 9 | Close | Close via X / Escape / click outside | Sheet closes normally | | |
| 10 | Overview | `youtube.com/playlists` | YouTube's own native sort works; our extension injects no sort control (removed in 1.1.0) | | |
| 11 | Badges | `youtube.com/playlists` | Every tile has an "own" (blue) or "subscribed" (gray) badge | | |
| 12 | Badges | Spot-check 3 badges against reality (open the playlist, check whether you can edit it) | Badge matches actual ownership | | |
| 13 | Show filter | Show = Own / Subscribed / All | Grid shows only the selected kind; persists on reload | | |
| 14 | Privacy | DevTools → Network on youtube.com with extension active; also `edge://extensions` → Details → "Inspect views" console | Zero requests to non-YouTube hosts; no console errors | | |
| 15 | Fail-silent | Temporarily break one selector (e.g. rename `ytd-add-to-playlist-renderer` in a local copy), load, use YouTube normally | No console errors; YouTube behaves 100% default; other features unaffected if their selectors still match | | |
| 16 | SPA navigation | Navigate video → playlists → video without reload | Filter and badges re-apply on each page | | |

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

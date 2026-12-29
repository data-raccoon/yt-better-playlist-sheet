# Changelog

All notable changes to the YT Better Playlist Sheet extension are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/); versions follow
[SemVer](https://semver.org/).

## [3.0.2]

- Fixed the search box appearing late: it now shows as soon as YouTube reveals
  the dialog, instead of waiting for the next unrelated page change.

## [3.0.1]

- Renamed from "YT Lists" to "YT Better Playlist Sheet". The extension ID is
  unchanged, and so is the behavior.

## [3.0.0]

- Search only: the extension now adds the search box to the "Save to…" dialog
  and changes nothing else. Removed the local checkmark flip, the automatic
  re-open after ticking, the own/subscribed badges and Show filter on
  `/playlists`, and the red layout-changed toasts.
- Escape and Tab pressed in the search box now reach YouTube, so Escape closes
  the dialog as usual.
- Rows are hidden through an attribute instead of inline styles, and leftovers
  are removed when YouTube reuses the sheet for another menu.

## [2.1.3]

- Fixed the re-open never firing (`re-open: saveBtn=false`): the Save button's
  aria-label often sits on a wrapper (`yt-button-shape`), not the `button`.
  The extension now remembers the exact element the user clicked to open the
  sheet and re-clicks its deepest inner button.

## [2.1.1]

- Close detection hardened: a 400ms poller re-checks `findDialog()` after a
  toggle and triggers the Save-button re-open no matter how YouTube hides the
  sheet (the MutationObserver alone missed property-only closes).
- Self-diagnostic de-noised: the "no rows" warning now re-finds the dialog and
  waits 5s, so YouTube's post-click re-render no longer flashes a false
  "layout changed" toast.

## [2.1.0]

- Reworked the toggle to observe-only: the extension no longer intercepts
  events or calls the API itself (the 2026 rows don't expose playlist IDs in
  the DOM, which made interception unreliable). Instead it flips the checkmark
  locally on the first pointer/key event of an interaction — the event still
  reaches YouTube, so server state stays correct — and if YouTube closes the
  sheet after a toggle, it re-opens it via the Save button after 1.5s.
  Privacy claim restored: no network requests at all.

## [2.0.2]

- Toggle interception now covers pointerdown (the 2026 sheet toggles on
  pointerdown, not click) and keyboard; the follow-up click is swallowed so the
  toggle fires exactly once. Sheet no longer closes on tick.
- Watch Later ("WL") is no longer intercepted — it needs a different endpoint,
  so it falls back to YouTube's native handling instead of appearing dead.
- Self-diagnostic no longer false-positives: the "no rows" warning waits 2s
  for lazy row rendering, and the Save-click check waits 3s.

## [2.0.1]

- Fixed swallowed clicks: 2026 sheet rows often carry no `list=` link, so the
  playlist ID was empty and the intercepted click went nowhere (no local flip,
  no native handling). Now the ID is extracted from links, playlist-id attrs,
  or Watch Later ("WL"); if no ID is found the event is left to YouTube
  natively instead of being swallowed.

## [2.0.0]

- Stay-open replaced by an owned toggle: row clicks in the save sheet are
  intercepted before YouTube handles them, so the sheet never closes and never
  waits for YouTube to register the change. The checkmark flips locally at
  once, the next click sends the opposite action (add ↔ remove), and the
  change is applied via YouTube's same-origin API
  (`youtubei/v1/playlist/edit_playlist`, ACTION_ADD_VIDEO / ACTION_REMOVE_VIDEO).
  Icon reverts + warning toast if the API call fails. Privacy claim updated:
  network requests only to youtube.com.

## [1.4.2]

- Re-open delay raised to 1.5s: YouTube registers the toggle only after a
  moment, and re-opening at 600ms showed stale check state (the update only
  appeared on the next open). Verify/retry window raised to 700ms.

## [1.4.1]

- Re-open after a toggle-close is delayed 600 ms so YouTube can register the
  add/remove first (no stale check state), and verified 500 ms later — if the
  sheet did not re-open, Save is clicked once more.

## [1.4.0]

- Stay-open reworked: instead of reverting YouTube's close (which desynced its
  popup state — checkmark never updated, outside-click close stopped working),
  a toggle-close now re-opens the sheet by clicking YouTube's own Save button.
  DOM is never re-attached, so native check-state updates and closing behave
  normally. Trade-off: a brief close/re-open flicker is possible.

## [1.3.5]

- Stay-open revert now only re-attaches popup/dialog containers, never rows:
  YouTube replaces a row on check-state change, and resurrecting the old
  detached row made the bookmark appear unchanged and broke un-ticking.

## [1.3.4]

- Save sheet also qualifies via its header ("Save…", multilingual), because
  toggleable rows render only after the sheet shell — 1.3.3's row-only check
  made the filter disappear from the real save sheet. The "…" menu has
  neither toggleable rows nor a Save header and stays untouched.

## [1.3.3]

- Save-sheet detection now requires a toggleable/checkbox row
  (`toggleable-list-item-view-model`, `paper-checkbox`, …). The 2026 "…"
  overflow menu is also a `yt-sheet-view-model` with `yt-list-item-view-model`
  rows — plain list rows no longer qualify, so the filter only appears in the
  actual save sheet.

## [1.3.2]

- Fixed the filter input appearing in the "…" overflow menu: a generic dialog
  now only counts as the save sheet if it actually contains playlist rows, so
  menus with just a "Save to playlist" entry are ignored.

## [1.3.1]

- Fixed duplicated elements in menus after ticking: the stay-open revert now
  only re-appends nodes that are truly detached (YouTube moves rows on check
  state changes — re-appending those duplicated them). Injected filter inputs
  and badges are deduplicated on every pass.

## [1.3.0]

- Save-dialog detection now targets the current (2026) bottom-sheet UI:
  `yt-sheet-view-model` inside `ytd-popup-container > tp-yt-iron-dropdown`,
  rows `toggleable-list-item-view-model` / `yt-list-item-view-model`, with
  legacy and generic `role="dialog"` fallbacks. Save-button label check is
  multilingual and uses the closest button's aria-label.

## [1.2.0]

- Save-dialog detection made selector-agnostic (legacy tag first, then generic
  visible `role="dialog"` with playlist text; rows = checkbox wrappers), after
  YouTube's lockup-era bundles dropped the old `ytd-add-to-playlist-*` tags
  from public markup. New self-diagnostic: clicking Save with no detectable
  dialog shows a warning toast.

## [1.1.0]

- Removed the injected sort toolbar from the playlist overview — YouTube now
  provides native sorting there. Kept the own/subscribed badges and the
  Show filter. Save-dialog widget (searchable, stay-open) unchanged.

## [Unreleased]

- Process: added `QA.md` manual human-in-the-loop checklist with a per-release
  sign-off log; releases now require `npm test` green + a completed QA row
  (see README "Release process").
- Autodetection of YouTube layout changes, two layers: runtime self-diagnostic
  toast in the extension when expected selectors vanish, and `canary.mjs`
  (daily cron) diffing public-page `ytd-*`/`yt-*` markers against
  `canary-baseline.json`.

## [1.0.0] — public release

- Fixed extension ID via a `key` in the manifest (stable ID across installs).
- Added icons (16/48/128) and `minimum_chrome_version`.
- Hardened `content.js`: double-run guard, `try/catch` around every observer
  callback and event listener, safe `localStorage` access — one YouTube DOM
  change can no longer kill the whole script.
- Searchable, stay-open "Save to playlist" dialog (since 0.1.0/0.2.0).
- Sortable playlist overview with own/subscribed badges and Show filter
  (since 0.2.0/0.3.0).

## [0.3.0]

- Own vs subscribed badges on the playlist overview plus All/Own/Subscribed
  filter, persisted in `localStorage`.

## [0.2.0]

- Sort toolbar on `/playlists` (Default, Title A–Z/Z–A, Most videos,
  Recently updated), persisted in `localStorage`.

## [0.1.0]

- Initial scaffold: filter input in the "Save to…" dialog and stay-open
  behavior after ticking a playlist checkbox.

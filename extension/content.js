"use strict";

// YT Lists — content script.
// 1. Injects a filter input into YouTube's "Save to playlist" sheet.
// 2. Instant local checkmark flip on row toggle (observe-only, events pass
//    through to YouTube) + re-open via the Save button if YouTube closes the
//    sheet after a toggle.
// 3. Badges playlist-overview tiles (/playlists) as "own" vs "subscribed"
//    and can filter by that. (Sorting removed: YouTube now offers native sort.)
// All behaviors are best-effort against YouTube's DOM and fail silently.

(() => {
  if (window.__ytlContentLoaded) return;
  window.__ytlContentLoaded = true;
  const VERSION = (typeof chrome !== "undefined" && chrome.runtime?.getManifest?.().version) || "?";
  console.info(`[yt-lists] v${VERSION} loaded`);

  // localStorage can throw (disabled cookies, opaque origins) — never let
  // that kill the script.
  function storageGet(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  function storageSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }
  // Wrap observer callbacks so one bad DOM change cannot break the others.
  function safe(fn) {
    return (...args) => {
      try {
        fn(...args);
      } catch {
        /* fail silently */
      }
    };
  }

  const FILTER_CLASS = "ytl-filter";
  // Legacy fast path first; then generic: any visible dialog mentioning
  // playlists (YouTube renames the specific tags, role/text is stable).
  const DIALOG_SELECTOR = "ytd-add-to-playlist-renderer";
  const DIALOG_SELECTORS = [
    "ytd-add-to-playlist-renderer",
    "yt-dialog",
    "tp-yt-paper-dialog",
    '[role="dialog"]',
  ];
  const DIALOG_TEXT_RE = /playlist|watch later|später ansehen|speichern/i;
  const CHECKBOX_SELECTOR =
    '[role="checkbox"], paper-checkbox, tp-yt-paper-checkbox, input[type="checkbox"]';
  // Rows: current view-model UI (2026) first, then legacy tags.
  const ROW_SELECTORS = [
    "toggleable-list-item-view-model",
    "yt-list-item-view-model",
    "ytd-playlist-row-renderer",
    "ytd-add-to-playlist-renderer-row",
    ".ytd-add-to-playlist-renderer-row",
  ];
  const SHEET_SELECTOR = "yt-sheet-view-model";
  // Only rows that represent a toggleable playlist entry prove this is the
  // save sheet — plain yt-list-item-view-model rows are also used by the
  // "…" overflow menu, which must NOT get a filter.
  const SAVE_ROW_SELECTOR =
    'toggleable-list-item-view-model, [role="checkbox"], paper-checkbox, tp-yt-paper-checkbox, input[type="checkbox"]';
  const SAVE_HEADER_RE = /^(save|speichern|guardar|salvar|enregistrer|salva|сохранить)\b/i;

  // A sheet is the save sheet if it has toggleable rows OR a "Save…" header.
  // Rows can render after the sheet shell, so the header is the reliable
  // early signal; the "…" menu has neither.
  function isSaveSheet(sheet) {
    if (sheet.querySelector(SAVE_ROW_SELECTOR)) return true;
    const header = sheet.querySelector("yt-panel-header-view-model, [slot='header']");
    const label = header ? (header.getAttribute("aria-label") || header.textContent || "") : "";
    return SAVE_HEADER_RE.test(label.trim());
  }
  // Stay-open + instant feedback strategy: we do NOT intercept YouTube's
  // events (no API calls, no swallowed clicks). We only flip the checkmark
  // locally on the first pointer event of an interaction, and if YouTube
  // closes the sheet after a toggle, we re-open it via its own Save button.
  const handledRows = new WeakSet();
  let lastToggleAt = 0;
  const REOPEN_DELAY_MS = 1500;
  const REOPEN_VERIFY_MS = 700;
  let reopenScheduled = false;
  const SHOW_KEY = "ytl-playlist-show";
  const PLAYLIST_ITEM = "ytd-playlist-renderer";
  const BADGE_CLASS = "ytl-badge";

  // ---- runtime self-diagnostic: autodetect YouTube layout changes ----
  const warned = new Set();
  function warnFeature(feature) {
    if (warned.has(feature)) return;
    warned.add(feature);
    console.warn(`[yt-lists] YouTube layout may have changed; "${feature}" may not work.`);
    const toast = document.createElement("div");
    toast.className = "ytl-toast";
    toast.textContent = `YT Lists: YouTube layout changed — "${feature}" may not work (click to dismiss)`;
    toast.addEventListener("click", () => toast.remove());
    document.body.appendChild(toast);
  }

  // ---- 2b: local icon flip + re-open if YouTube closes the sheet ----

  function isRowChecked(row) {
    if (row.classList.contains("ytl-checked")) return true;
    if (row.getAttribute("aria-checked") === "true") return true;
    const cb = row.querySelector(CHECKBOX_SELECTOR);
    return !!cb && cb.getAttribute("aria-checked") === "true";
  }

  function applyRowState(row, checked) {
    row.classList.toggle("ytl-checked", checked);
    row.setAttribute("aria-checked", checked ? "true" : "false");
    const cb = row.querySelector(CHECKBOX_SELECTOR);
    if (cb) cb.setAttribute("aria-checked", checked ? "true" : "false");
  }

  function flipRowLocally(row) {
    applyRowState(row, !isRowChecked(row)); // instant feedback; next click = opposite
    lastToggleAt = Date.now();
    console.info(`[yt-lists] row toggle: flipped=${isRowChecked(row)}`);
  }

  // The exact element the user clicked to open the sheet is the reliable
  // re-open target; fall back to scanning if it is gone.
  let lastSaveButton = null;
  function findSaveButton() {
    if (lastSaveButton && lastSaveButton.isConnected) return lastSaveButton;
    for (const el of document.querySelectorAll('button, [role="button"], yt-button-shape, yt-button-renderer, [aria-label]')) {
      const label = (el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || "").trim();
      if (SAVE_HEADER_RE.test(label)) return el.closest('button, [role="button"]') || el;
    }
    return null;
  }
  function clickSave() {
    const el = findSaveButton();
    if (!el) return false;
    // Click the deepest clickable element — handlers usually live on the
    // inner <button>, and events don't bubble downward from a wrapper.
    const target = el.querySelector("button, [role='button']") || el;
    target.click();
    return true;
  }
  function scheduleReopen() {
    if (reopenScheduled) return;
    reopenScheduled = true;
    console.info("[yt-lists] sheet closed after toggle — scheduling re-open");
    setTimeout(
      safe(() => {
        if (Date.now() - lastToggleAt > REOPEN_DELAY_MS + 800) {
          reopenScheduled = false;
          return;
        }
        if (findDialog()) {
          reopenScheduled = false;
          console.info("[yt-lists] re-open check: sheet still open, no action");
          return; // never closed
        }
        console.info(`[yt-lists] re-open: saveBtn=${!!findSaveButton()}`);
        if (clickSave()) {
          setTimeout(
            safe(() => {
              reopenScheduled = false;
              if (!findDialog()) clickSave(); // re-open did not register; try once more
            }),
            REOPEN_VERIFY_MS
          );
        } else {
          reopenScheduled = false;
        }
      }),
      REOPEN_DELAY_MS
    );
  }
  const CLOSEABLE_SELECTOR =
    "ytd-popup-container, tp-yt-iron-dropdown, yt-sheet-view-model, yt-dialog, tp-yt-paper-dialog, " +
    DIALOG_SELECTOR +
    ', [role="dialog"]';
  function isCloseableContainer(node) {
    return (
      node.nodeType === 1 &&
      (node.matches(CLOSEABLE_SELECTOR) || !!node.querySelector(SHEET_SELECTOR + ", " + DIALOG_SELECTOR))
    );
  }
  const closeObserver = new MutationObserver(
    safe((mutations) => {
      if (Date.now() - lastToggleAt > REOPEN_DELAY_MS + 800) return;
      for (const m of mutations) {
        if (m.type === "attributes" && isCloseableContainer(m.target)) {
          if (m.target.hasAttribute("hidden") || m.target.style.display === "none") scheduleReopen();
        } else if (m.type === "childList") {
          for (const node of m.removedNodes) {
            if (!node.isConnected && isCloseableContainer(node)) scheduleReopen();
          }
        }
      }
    })
  );
  // Poller: catches closes however YouTube hides the sheet (property-only
  // state, class toggles, …) — if the dialog is gone right after a toggle,
  // schedule the re-open.
  setInterval(
    safe(() => {
      if (Date.now() - lastToggleAt > REOPEN_DELAY_MS + 800) return;
      if (!findDialog()) scheduleReopen();
    }),
    400
  );

  const style = document.createElement("style");
  style.textContent = `
    input.${FILTER_CLASS} {
      position: sticky;
      top: 0;
      z-index: 1;
      box-sizing: border-box;
      width: calc(100% - 24px);
      margin: 8px 12px;
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid var(--yt-spec-outline, #ccc);
      background: var(--yt-spec-raised-background, #fff);
      color: var(--yt-spec-text-primary, #000);
    }
    .ytl-sortbar {
      margin: 8px 12px;
      font: 13px sans-serif;
      color: var(--yt-spec-text-primary, #000);
    }
    .ytl-sortbar select {
      margin-left: 6px;
      padding: 4px 8px;
      border-radius: 8px;
      border: 1px solid var(--yt-spec-outline, #ccc);
      background: var(--yt-spec-raised-background, #fff);
      color: inherit;
    }
    .ytl-tile {
      position: relative;
    }
    .${BADGE_CLASS} {
      position: absolute;
      top: 8px;
      left: 8px;
      z-index: 2;
      padding: 2px 8px;
      border-radius: 10px;
      font: 11px sans-serif;
      color: #fff;
      pointer-events: none;
    }
    .ytl-own .${BADGE_CLASS} {
      background: #065fd4;
    }
    .ytl-sub .${BADGE_CLASS} {
      background: #606060;
    }
    .ytl-checked [role="checkbox"],
    .ytl-checked paper-checkbox,
    .ytl-checked tp-yt-paper-checkbox {
      background: #065fd4 !important;
      border-color: #065fd4 !important;
    }
    .ytl-checked {
      font-weight: 600;
    }
    .ytl-toast {
      position: fixed;
      bottom: 16px;
      right: 16px;
      z-index: 2147483647;
      max-width: 320px;
      padding: 10px 14px;
      border-radius: 8px;
      background: #b00020;
      color: #fff;
      font: 13px sans-serif;
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
    }
  `;
  document.head.appendChild(style);

  // ---- 1 + 2: save dialog filter and stay-open ----

  function isVisible(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.hasAttribute("hidden")) return false;
      if (n.style && n.style.display === "none") return false;
    }
    return true;
  }

  function findDialog() {
    const legacy = document.querySelector(DIALOG_SELECTOR);
    if (legacy) return legacy;
    // Current save UI (2026): a bottom sheet holding the playlist list,
    // inside ytd-popup-container > tp-yt-iron-dropdown.
    for (const sheet of document.querySelectorAll(SHEET_SELECTOR)) {
      if (isVisible(sheet) && isSaveSheet(sheet)) return sheet;
    }
    // Generic fallback: any visible dialog mentioning playlists AND containing
    // a toggleable row — a "…" menu with only a "Save to playlist" entry must
    // not be mistaken for the save sheet.
    for (const sel of DIALOG_SELECTORS) {
      for (const el of document.querySelectorAll(sel)) {
        if (
          isVisible(el) &&
          DIALOG_TEXT_RE.test(el.textContent || "") &&
          el.querySelector(SAVE_ROW_SELECTOR)
        ) {
          return el;
        }
      }
    }
    return null;
  }

  function getRows(dialog) {
    for (const sel of ROW_SELECTORS) {
      const rows = dialog.querySelectorAll(sel);
      if (rows.length > 0) return Array.from(rows);
    }
    // Generic: each row is the element wrapping a checkbox in the dialog.
    const rows = new Set();
    for (const cb of dialog.querySelectorAll(CHECKBOX_SELECTOR)) {
      const row =
        cb.closest('[role="menuitemcheckbox"], [role="menuitem"], [role="option"], li') ||
        cb.parentElement;
      if (row && dialog.contains(row)) rows.add(row);
    }
    if (rows.size > 0) return [...rows];
    const container = dialog.querySelector("#items, #contents, [slot='content']");
    if (container) return Array.from(container.children);
    return [];
  }

  // Only write when the value changes — every DOM write re-triggers the
  // observers, so idempotent writes keep the mutation loop from spinning.
  function setDisplay(el, value) {
    if (el.style.display !== value) el.style.display = value;
  }

  function applyFilter(dialog, input) {
    const q = input.value.trim().toLowerCase();
    for (const row of getRows(dialog)) {
      const title = (row.textContent || "").toLowerCase();
      setDisplay(row, !q || title.includes(q) ? "" : "none");
    }
  }

  function injectFilter(dialog) {
    // Remove duplicates: stale copies in cloned/hidden sheets, or extras
    // injected into this dialog.
    for (const extra of document.querySelectorAll("input." + FILTER_CLASS)) {
      if (!dialog.contains(extra)) extra.remove();
    }
    const existing = dialog.querySelectorAll("input." + FILTER_CLASS);
    for (let i = 1; i < existing.length; i++) existing[i].remove();
    let input = dialog.querySelector("input." + FILTER_CLASS);
    if (input) return input;
    input = document.createElement("input");
    input.type = "search";
    input.className = FILTER_CLASS;
    input.placeholder = "Filter playlists…";
    input.setAttribute("aria-label", "Filter playlists");
    input.addEventListener("input", () => applyFilter(dialog, input));
    input.addEventListener("keydown", (e) => e.stopPropagation());
    dialog.prepend(input);
    input.focus();
    return input;
  }

  const dialogObserver = new MutationObserver(
    safe(() => {
      const dialog = findDialog();
      if (!dialog) return;
      const input = injectFilter(dialog);
      if (input) applyFilter(dialog, input);
      if (getRows(dialog).length === 0) {
        // Rows render/re-render after the sheet shell and after toggles —
        // re-find the dialog fresh and only warn if rows are still missing.
        setTimeout(
          safe(() => {
            const fresh = findDialog();
            if (fresh && getRows(fresh).length === 0) warnFeature("save-dialog filter");
          }),
          5000
        );
      }
    })
  );

  // Row clicks inside the save sheet are handled entirely by us: stopping
  // propagation in the capture phase means YouTube never closes the sheet and
  // never re-renders the row, so the local icon flip is the only visual update.

  // Self-diagnostic: clicking a "Save" button should produce a detectable
  // dialog; if it doesn't, our detection is stale and we say so.
  let dialogCheckTimer = null;
  function scheduleDialogCheck() {
    if (dialogCheckTimer) return;
    dialogCheckTimer = setTimeout(
      safe(() => {
        dialogCheckTimer = null;
        if (!findDialog()) warnFeature("save-dialog detection");
      }),
      3000
    );
  }

  // Observe-only row handling: flip the icon locally on the first pointer
  // event of an interaction, but never stop propagation — YouTube handles the
  // actual toggle natively, so its state stays correct and nothing is lost.
  function rowFromEvent(e) {
    if (!(e.target instanceof Element)) return null;
    const dialog = findDialog();
    if (!dialog || !dialog.contains(e.target)) return null;
    const row =
      e.target.closest(ROW_SELECTORS.join(", ")) ||
      e.target.closest(CHECKBOX_SELECTOR)?.closest(ROW_SELECTORS.join(", "));
    return row && dialog.contains(row) ? row : null;
  }
  document.addEventListener(
    "pointerdown",
    safe((e) => {
      const row = rowFromEvent(e);
      if (row && !handledRows.has(row)) {
        handledRows.add(row);
        flipRowLocally(row);
      }
    }),
    true
  );
  document.addEventListener(
    "keydown",
    safe((e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const row = rowFromEvent(e);
      if (row && !handledRows.has(row)) {
        handledRows.add(row);
        flipRowLocally(row);
      }
    }),
    true
  );
  document.addEventListener(
    "click",
    safe((e) => {
      const row = rowFromEvent(e);
      // If pointerdown already flipped this row, skip (avoid double flip);
      // otherwise flip now. Either way the event continues to YouTube.
      if (row && !handledRows.has(row)) flipRowLocally(row);
      const btn = e.target instanceof Element ? e.target.closest('button, [role="button"], yt-button-shape, yt-button-renderer') : null;
      const label = ((btn && (btn.getAttribute("aria-label") || btn.getAttribute("title"))) || (e.target instanceof Element ? e.target.getAttribute("aria-label") : "") || e.target.textContent || "").trim();
      if (/^(save|speichern|guardar|salvar|enregistrer|salva|сохранить)\b/i.test(label)) {
        if (btn) lastSaveButton = btn;
        scheduleDialogCheck();
      }
    }),
    true
  );

  // ---- 3: playlist overview own/subscribed badges ----

  function isPlaylistsOverview() {
    return (
      /\/playlists\/?$/.test(location.pathname) ||
      /\/feed\/playlists\/?$/.test(location.pathname)
    );
  }

  function collectItems(container) {
    return Array.from(container.children).filter(
      (c) => c.tagName.toLowerCase() === PLAYLIST_ITEM
    );
  }

  let overviewContainer = null;

  // Heuristic: YouTube renders an overflow menu (ytd-menu-renderer) only on
  // playlists you can manage, i.e. your own. Adjust here if the DOM changes.
  function isOwnPlaylist(el) {
    return !!el.querySelector("ytd-menu-renderer");
  }

  function classifyTiles() {
    if (!overviewContainer || !overviewContainer.isConnected) return;
    const show = storageGet(SHOW_KEY) || "all";
    for (const el of collectItems(overviewContainer)) {
      const own = isOwnPlaylist(el);
      el.classList.add("ytl-tile");
      el.classList.toggle("ytl-own", own);
      el.classList.toggle("ytl-sub", !own);
      const badges = el.querySelectorAll("." + BADGE_CLASS);
      for (let i = 1; i < badges.length; i++) badges[i].remove();
      let badge = badges[0];
      if (!badge) {
        badge = document.createElement("span");
        badge.className = BADGE_CLASS;
        el.appendChild(badge);
      }
      const label = own ? "own" : "subscribed";
      if (badge.textContent !== label) badge.textContent = label;
      let visible = true;
      if (show === "own") visible = own;
      else if (show === "subscribed") visible = !own;
      setDisplay(el, visible ? "" : "none");
    }
  }

  function initOverview() {
    if (!isPlaylistsOverview()) return;
    const first = document.querySelector(PLAYLIST_ITEM);
    if (!first) {
      // Page is the overview but no known tiles: either still loading/logged
      // out, or YouTube renamed the tile element. Warn once after a delay.
      if (!initOverview.warnScheduled) {
        initOverview.warnScheduled = true;
        setTimeout(
          safe(() => {
            if (!document.querySelector(PLAYLIST_ITEM)) {
              const anyTiles = document.querySelector(
                "ytd-rich-grid-renderer, ytd-two-column-browse-results-renderer, ytd-browse-response"
              );
              if (anyTiles) warnFeature("overview badges");
            }
          }),
          3000
        );
      }
      return;
    }
    initOverview.warnScheduled = false;
    const container = first.parentElement;
    if (!container) return;
    if (overviewContainer !== container) {
      overviewContainer = container;
      let bar = document.querySelector(".ytl-sortbar");
      if (!bar) {
        bar = document.createElement("div");
        bar.className = "ytl-sortbar";
        const showLabel = document.createElement("label");
        showLabel.textContent = "Show: ";
        const showSelect = document.createElement("select");
        for (const [value, text] of [["all", "All"], ["own", "Own"], ["subscribed", "Subscribed"]]) {
          const opt = document.createElement("option");
          opt.value = value;
          opt.textContent = text;
          showSelect.appendChild(opt);
        }
        showSelect.value = storageGet(SHOW_KEY) || "all";
        showSelect.addEventListener("change", () => {
          storageSet(SHOW_KEY, showSelect.value);
          classifyTiles();
        });
        showLabel.appendChild(showSelect);
        bar.appendChild(showLabel);
        container.parentElement.insertBefore(bar, container);
      }
    }
    classifyTiles();
  }

  const overviewObserver = new MutationObserver(safe(() => initOverview()));

  dialogObserver.observe(document.documentElement, { childList: true, subtree: true });
  closeObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden", "style", "class"],
  });
  overviewObserver.observe(document.documentElement, { childList: true, subtree: true });
  safe(initOverview)();
})();

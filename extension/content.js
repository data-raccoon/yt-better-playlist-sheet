"use strict";

// YT Better Playlist Sheet — content script.
// Adds a search box to YouTube's "Save to playlist" sheet. Nothing else:
// ticking, closing, check state and every other page stay YouTube's own.
// Best-effort against YouTube's DOM; fails silently.

(() => {
  if (window.__ytlContentLoaded) return;
  window.__ytlContentLoaded = true;
  const VERSION = (typeof chrome !== "undefined" && chrome.runtime?.getManifest?.().version) || "?";
  console.info(`[yt-better-playlist-sheet] v${VERSION} loaded`);

  const FILTER_CLASS = "ytl-filter";
  // Rows are hidden through our own attribute, so YouTube's inline styles are
  // never touched and a cleared search restores exactly what was there.
  const HIDDEN_ATTR = "data-ytl-hidden";

  // Legacy tag first; then generic: any visible dialog mentioning playlists
  // (YouTube renames the specific tags, role/text is stable).
  const LEGACY_DIALOG = "ytd-add-to-playlist-renderer";
  const GENERIC_DIALOGS = ["yt-dialog", "tp-yt-paper-dialog", '[role="dialog"]'];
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
  // Only toggleable rows prove this is the save sheet — plain
  // yt-list-item-view-model rows are also used by the "…" overflow menu,
  // which must NOT get a search box.
  const SAVE_ROW_SELECTOR = "toggleable-list-item-view-model, " + CHECKBOX_SELECTOR;
  const SAVE_HEADER_RE = /^(save|speichern|guardar|salvar|enregistrer|salva|сохранить)\b/i;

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
    [${HIDDEN_ATTR}] {
      display: none !important;
    }
  `;
  document.head.appendChild(style);

  function isVisible(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.hasAttribute("hidden")) return false;
      if (n.style && n.style.display === "none") return false;
    }
    return true;
  }

  // A sheet is the save sheet if it has toggleable rows OR a "Save…" header.
  // Rows can render after the sheet shell, so the header is the reliable
  // early signal; the "…" menu has neither.
  function isSaveSheet(sheet) {
    if (sheet.querySelector(SAVE_ROW_SELECTOR)) return true;
    const header = sheet.querySelector("yt-panel-header-view-model, [slot='header']");
    const label = header ? header.getAttribute("aria-label") || header.textContent || "" : "";
    return SAVE_HEADER_RE.test(label.trim());
  }

  function findDialog() {
    const legacy = document.querySelector(LEGACY_DIALOG);
    if (legacy) return legacy;
    // Current save UI (2026): a bottom sheet holding the playlist list,
    // inside ytd-popup-container > tp-yt-iron-dropdown.
    for (const sheet of document.querySelectorAll(SHEET_SELECTOR)) {
      if (isVisible(sheet) && isSaveSheet(sheet)) return sheet;
    }
    // Generic fallback: must also contain a toggleable row — a "…" menu with
    // only a "Save to playlist" entry must not be mistaken for the save sheet.
    for (const sel of GENERIC_DIALOGS) {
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
      if (row && row !== dialog && dialog.contains(row)) rows.add(row);
    }
    return [...rows];
  }

  function applyFilter(dialog, input) {
    const q = input.value.trim().toLowerCase();
    for (const row of getRows(dialog)) {
      const match = !q || (row.textContent || "").toLowerCase().includes(q);
      row.toggleAttribute(HIDDEN_ATTR, !match);
    }
  }

  // YouTube reuses and clones popups: drop search boxes (and our row hiding)
  // left anywhere other than the open save sheet.
  function cleanUpOutside(dialog) {
    for (const el of document.querySelectorAll(`input.${FILTER_CLASS}, [${HIDDEN_ATTR}]`)) {
      if (dialog && dialog.contains(el)) continue;
      if (el.matches("input." + FILTER_CLASS)) el.remove();
      else el.removeAttribute(HIDDEN_ATTR);
    }
  }

  function ensureFilter(dialog) {
    const [existing, ...extras] = dialog.querySelectorAll("input." + FILTER_CLASS);
    for (const extra of extras) extra.remove();
    if (existing) return existing;
    const input = document.createElement("input");
    input.type = "search";
    input.className = FILTER_CLASS;
    input.placeholder = "Filter playlists…";
    input.setAttribute("aria-label", "Filter playlists");
    input.addEventListener("input", () => applyFilter(dialog, input));
    // Keep typed letters away from YouTube's shortcuts (f, k, …), but let
    // Escape (close) and Tab (focus handling) reach the sheet as usual.
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
    });
    dialog.prepend(input);
    input.focus();
    return input;
  }

  function update() {
    try {
      const dialog = findDialog();
      cleanUpOutside(dialog);
      if (dialog) applyFilter(dialog, ensureFilter(dialog));
    } catch {
      /* fail silently: YouTube keeps working as normal */
    }
  }

  // YouTube often fills a popup while it is hidden and then reveals it by
  // changing only an attribute, so watch for that too. Style changes happen
  // constantly elsewhere (e.g. the player), so ignore those outside popups.
  const POPUP_SELECTOR = ["ytd-popup-container", "tp-yt-iron-dropdown", SHEET_SELECTOR, LEGACY_DIALOG]
    .concat(GENERIC_DIALOGS)
    .join(", ");
  new MutationObserver((mutations) => {
    if (mutations.some((m) => m.type === "childList" || m.target.matches(POPUP_SELECTOR))) update();
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["style", "hidden"],
  });
  update();
})();

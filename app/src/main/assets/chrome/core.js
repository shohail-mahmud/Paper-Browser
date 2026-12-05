"use strict";
/* State, navigation and drawing.
   The application (Kotlin) owns the web pages and everything stored on disk. This script owns the
   mobile shell — the address pill, the bottom toolbar, the sheets, the tab switcher — and the
   internal pages, and talks to the application through the bridge. */

const host = {
  send(msg) {
    try {
      /* The phone's Back button asks the interface first: is something open that it should close? */
      if (msg.t === "back.pressed") return { handled: closeTop() };
      if (msg.t === "back" && !("id" in msg)) return { handled: goBack() };
      const raw = window.browserBridge.send(JSON.stringify(msg));
      return raw ? JSON.parse(raw) : {};
    } catch (err) {
      return { error: String(err) };
    }
  }
};

/* Script errors are reported to the application, which writes them to stderr. */
window.addEventListener("error", e => {
  try {
    host.send({ t: "log", level: "error",
      msg: `${e.message || "error"} @ ${String(e.filename || "").split("/").pop()}:${e.lineno}` });
  } catch (_) { /* nothing else can be done */ }
});
window.addEventListener("unhandledrejection", e => {
  try {
    const r = e.reason;
    host.send({ t: "log", level: "error", msg: "unhandled: " + String((r && r.stack) || r) });
  } catch (_) { /* nothing else can be done */ }
});

const boot = host.send({ t: "ready" });
if (boot.error) host.send({ t: "log", level: "error", msg: "ready: " + boot.error });
if (boot.touch) document.documentElement.classList.add("touch");

/* ------------------------------ Data ------------------------------ */
const ENGINES = {};
(boot.engines || []).forEach(e => {
  ENGINES[e.id] = {
    id: e.id, name: e.name, suggest: e.suggest || null,
    logo: engineLogo(e.id),
    url: q => e.search.replace("{q}", encodeURIComponent(q))
  };
});
const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
                "August", "September", "October", "November", "December"];
const DOW = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const ETP = { standard: "Standard", strict: "Strict", custom: "Custom" };
const ZOOMS = [50, 67, 80, 90, 100, 110, 125, 150, 175, 200];
const TOOLS = [
  { id: "text", name: "Text Extractor", icon: "text", desc: "Extract the readable text of the page as plain text or Markdown." },
  { id: "shot", name: "Full Page Screenshot", icon: "camera", desc: "Capture the whole page or the visible part as PNG." },
  { id: "color", name: "Color Picker", icon: "dropper", desc: "Pick any colour on the page and read it as HEX, RGB or HSL." },
  { id: "font", name: "Font Inspector", icon: "font", desc: "Show the declared and the actually rendered font, size, weight and spacing." },
  { id: "element", name: "Element Inspector", icon: "cursor", desc: "Tap an element to read its HTML and computed CSS." },
  { id: "asset", name: "Asset Extractor", icon: "image", desc: "List the images and background images a page uses and save them." }
];
/* Tools that wait for a tap on the page. */
const PICKERS = ["color", "font", "element"];
/* The menu sheet. Settings and About are always shown. */
const MENU = [
  { id: "newtab", name: "New tab", icon: "newtab" },
  { id: "bookmarks", name: "Bookmarks", icon: "bookmark" },
  { id: "history", name: "History", icon: "history" },
  { id: "downloads", name: "Downloads", icon: "download" },
  { id: "tools", name: "Page tools", icon: "tools" },
  { id: "calendar", name: "Calendar", icon: "calendar" },
  { id: "alarms", name: "Alarms", icon: "bell" },
  { id: "settings", name: "Settings", icon: "gear" },
  { id: "about", name: "About Paper", icon: "info" }
];
/* The shortcuts on the home page. */
const ACTIONS = [
  { id: "bookmarks", name: "Bookmarks", icon: "bookmark" },
  { id: "history", name: "History", icon: "history" },
  { id: "downloads", name: "Downloads", icon: "download" },
  { id: "settings", name: "Settings", icon: "gear" }
];

let RECENT = boot.recentSearches || [];
let SITES = boot.recentSites || [];
let BOOKMARKS = boot.bookmarks || [];
let HISTORY = boot.history || [];
let DOWNLOADS = boot.downloads || [];
let TASKS = boot.tasks || {};
let ALARMS = boot.alarms || [];
let SUGGEST = [];
const FOLDERS = boot.folders && boot.folders.length ? boot.folders : ["Downloads"];
const TODAY = boot.today || new Date().toISOString().slice(0, 10);

/* ------------------------------ Settings ------------------------------ */
const DEFAULTS = boot.defaults || {};
const settings = { ...DEFAULTS };
const NUM_KEYS = new Set(["cal.firstDay", "cal.timeFormat", "cal.reminder", "alarms.snooze", "a11y.zoom"]);
const get = k => settings[k];
const setSetting = (k, v) => {
  if (settings[k] === v) return;
  settings[k] = v;
  host.send({ t: "settings.set", key: k, value: v });
};
const engineId = () => ENGINES[get("search.engine")] ? get("search.engine") : "ddg";
const engineList = () => String(get("search.engines") || "").split(",").filter(id => ENGINES[id]);
const setEngineList = ids => setSetting("search.engines", ids.join(","));
const toMin = t => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
function fmtTime(t) {
  if (!t || get("cal.timeFormat") === 24) return t || "";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${pad2(m)} ${h < 12 ? "AM" : "PM"}`;
}
const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };
const displayUrl = url => String(url || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
function fmtWhen(ms) {
  if (!ms) return "";
  const d = new Date(ms), now = new Date();
  const day = x => x.toISOString().slice(0, 10);
  const t = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (day(d) === day(now)) return fmtTime(t);
  const y = new Date(now.getTime() - 86400000);
  if (day(d) === day(y)) return "Yesterday";
  return MONTHS[d.getMonth()].slice(0, 3) + " " + d.getDate();
}

/* ------------------------------ State ------------------------------ */
const state = {
  tabs: [], activeId: "", mru: [],
  tabsOpen: false, edit: null, menuOpen: false,
  toolsOpen: false, tool: null,
  pop: null,
  setPane: "home", setRoot: true, setQuery: "",
  cal: (() => { const [y, m] = TODAY.split("-").map(Number); return { y, m: m - 1, sel: TODAY }; })(),
  alarmForm: false, modal: null, banner: null,
  version: boot.version || "", platform: boot.platform || "", engineName: boot.engine || "",
  blocked: {}
};
/* The address and search editor: one input, one list. */
const aState = { open: false, items: [], active: -1 };

const home = () => ({ kind: "home", title: "New tab", url: "" });
const blank = () => ({ kind: "blank", title: "Blank page", url: "about:blank" });
let tabSeq = 0;
function touch(id) { state.mru = state.mru.filter(x => x !== id); state.mru.push(id); }
/* A tab is a stack of entries. The entry on top is what the tab shows. An entry is an internal
   page or a web page; a web page is drawn by the application's WebView (tab.wid). */
function mkTab(entry = home(), wid = 0) {
  const tab = { id: "t" + (++tabSeq), wid, stack: [entry], h: 0 };
  state.tabs.push(tab);
  touch(tab.id);
  return tab;
}
const activeTab = () => state.tabs.find(t => t.id === state.activeId) || state.tabs[0];
const entryOf = tab => tab.stack[tab.h];
const cur = () => entryOf(activeTab());
const webEntry = tab => tab.stack.find(e => e.kind === "web");
const activeWid = () => { const t = activeTab(); return t && cur().kind === "web" ? t.wid : 0; };
const canBack = tab => { const e = entryOf(tab); return e.kind === "web" ? (e.canBack || tab.h > 0) : tab.h > 0; };
const canFwd = tab => { const e = entryOf(tab); return e.kind === "web" ? (e.canFwd || tab.h < tab.stack.length - 1) : tab.h < tab.stack.length - 1; };

/* ------------------------------ Feedback ------------------------------ */
function toast(msg) {
  const box = $("#toasts");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  box.appendChild(el);
  while (box.children.length > 3) { box.firstChild.remove(); updateAvoid(); }
  mo.toastIn(el);
  setTimeout(() => { mo.toastOut(el); el.remove(); updateAvoid(); }, 3800);
  updateAvoid();
}
function flashLoad() { mo.load($("#loadbar")); }
function openModal({ title, body, buttons = [], wide = false }) {
  const m = $("#modal");
  const wasOpen = !m.hidden;
  m.innerHTML = `<div class="modal${wide ? " wide" : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><span class="modal-title">${esc(title)}</span>
        <button class="ibtn" type="button" data-act="modal-close" aria-label="Close">${icon("x")}</button></div>
      <div class="modal-body">${body}</div>
      <div class="modal-foot">${buttons.map((b, i) =>
        `<button class="btn${b.primary ? " primary" : ""}" type="button" data-act="modal-btn" data-i="${i}">${esc(b.label)}</button>`).join("")}</div>
    </div>`;
  m.hidden = false;
  state.modal = { buttons };
  const first = m.querySelector("input, select, textarea, .btn.primary, .btn");
  if (first) first.focus();
  if (!wasOpen) mo.modalIn(m);
  updateAvoid();
}
function closeModal() {
  const m = $("#modal");
  if (!m || m.hidden) return false;
  mo.modalOut(m);
  m.hidden = true;
  m.innerHTML = "";
  state.modal = null;
  updateAvoid();
  if (activeWid()) host.send({ t: "focus.page" });
  return true;
}

/* ------------------------------ Sheets and layers ------------------------------ */
/* Everything that opens over the page: sheets with a scrim, and the full-screen layers (the
   address editor and the tab switcher). Only one of them is open at a time. */
function syncScrim() { $("#scrim").hidden = !(state.pop || state.toolsOpen || state.menuOpen); }
function closePop() {
  if (!state.pop) return false;
  const pop = $("#pop-" + state.pop);
  mo.sheetOut(pop); pop.hidden = true;
  state.pop = null;
  state.alarmForm = false;
  $$("[data-pop]").forEach(b => b.setAttribute("aria-expanded", "false"));
  syncScrim(); updateAvoid();
  return true;
}
function openPop(name) {
  if (state.pop === name) { closePop(); return; }
  closePop(); closeTools(); closeMenu();
  const pop = $("#pop-" + name);
  if (name === "calendar") paintCalendar(); else if (name === "alarms") paintAlarms(); else paintSite();
  state.pop = name;
  pop.hidden = false;
  $$("[data-pop]").forEach(b => b.setAttribute("aria-expanded", String(b.dataset.pop === name)));
  const a = mo.sheetIn(pop);
  syncScrim(); updateAvoid();
  if (a) a.finished.then(() => { if (state.pop === name) updateAvoid(); });
}
function closeTools() {
  if (!state.toolsOpen) return false;
  const panel = $("#tools-panel");
  state.toolsOpen = false;
  mo.sheetOut(panel); panel.hidden = true;
  syncScrim(); updateAvoid();
  return true;
}
function openTools() {
  if (state.toolsOpen) { closeTools(); return; }
  closePop(); closeMenu();
  const panel = $("#tools-panel");
  state.toolsOpen = true;
  panel.hidden = false;
  renderTools();
  const a = mo.sheetIn(panel);
  syncScrim(); updateAvoid();
  /* The sheet animates in; refresh the cut-out once it settles so the hole matches the final panel position. */
  if (a) a.finished.then(() => { if (state.toolsOpen) updateAvoid(); });
}
function closeMenu() {
  if (!state.menuOpen) return false;
  const el = $("#sheet-menu");
  state.menuOpen = false;
  mo.sheetOut(el); el.hidden = true;
  $("#btn-menu").setAttribute("aria-pressed", "false");
  syncScrim(); updateAvoid();
  return true;
}
function openMenu() {
  if (state.menuOpen) { closeMenu(); return; }
  closePop(); closeTools();
  const el = $("#sheet-menu");
  state.menuOpen = true;
  el.hidden = false;
  renderMenu();
  $("#btn-menu").setAttribute("aria-pressed", "true");
  const a = mo.sheetIn(el);
  syncScrim(); updateAvoid();
  if (a) a.finished.then(() => { if (state.menuOpen) updateAvoid(); });
}
function closeEdit() {
  if (!state.edit) return false;
  state.edit = null;
  const ed = $("#editor"), d = $("#addr-drop"), m = $("#engine-menu");
  aState.open = false; aState.active = -1; aState.items = [];
  d.hidden = true; d.innerHTML = "";
  m.hidden = true;
  $("#engine-btn").setAttribute("aria-expanded", "false");
  ed.hidden = true;
  $("#addr").blur();
  updateAvoid();
  if (activeWid()) host.send({ t: "focus.page" });
  return true;
}
/* The editor opens from the address pill ("address") or the search box on the home page ("search"). */
function openEdit(mode) {
  if (state.edit) return;
  closeModal(); closePop(); closeTools(); closeMenu(); closeTabs();
  const ed = $("#editor"), a = $("#addr"), e = cur();
  state.edit = mode;
  a.value = mode === "address" && e.kind === "web" ? e.url : "";
  a.placeholder = mode === "search" ? "Search the web" : "Search or enter address";
  ed.hidden = false;
  renderEngineBtn();
  a.focus();
  if (a.value) a.select();
  openA();
  updateAvoid();
}
function closeTabs() {
  if (!state.tabsOpen) return false;
  const el = $("#tabswitch");
  state.tabsOpen = false;
  mo.fullOut(el); el.hidden = true;
  $("#btn-tabs").setAttribute("aria-pressed", "false");
  updateAvoid();
  if (activeWid()) host.send({ t: "focus.page" });
  return true;
}
function openTabs() {
  if (state.tabsOpen) { closeTabs(); return; }
  closeModal(); closePop(); closeTools(); closeMenu(); closeEdit();
  const el = $("#tabswitch");
  state.tabsOpen = true;
  el.hidden = false;
  renderTabs();
  $("#btn-tabs").setAttribute("aria-pressed", "true");
  mo.fullIn(el);
  updateAvoid();
}
function closeOverlays() { closeModal(); closePop(); closeTools(); closeMenu(); closeEdit(); closeTabs(); }

/* ------------------------------ Navigation ------------------------------ */
function navigate(entry) {
  /* Showing something else ends whatever the address editor was suggesting. */
  closeEdit();
  const tab = activeTab();
  tab.stack = tab.stack.slice(0, tab.h + 1);
  tab.stack.push(entry);
  tab.h = tab.stack.length - 1;
  state.tool = null;
  mo.setPage(0);
  flashLoad();
  renderAll();
}
/* Opens a web page in the active tab. A tab that already has a WebView goes on using it. */
function openWeb(url, opts = {}) {
  closeEdit();
  const tab = activeTab();
  let entry, wi = tab.stack.findIndex(e => e.kind === "web");
  if (wi >= 0) {
    tab.stack = tab.stack.slice(0, wi + 1);
    tab.h = wi;
    entry = tab.stack[wi];
  } else {
    entry = { kind: "web", title: displayUrl(url), url, host: hostOf(url), k: (hostOf(url)[0] || "•").toUpperCase(),
              loading: true, progress: 0, canBack: false, canFwd: false, fav: null };
    tab.stack = tab.stack.slice(0, tab.h + 1);
    tab.stack.push(entry);
    tab.h = tab.stack.length - 1;
    if (!tab.wid) {
      const r = host.send({ t: "tab.new" });
      if (!r.id) { tab.stack.pop(); tab.h = tab.stack.length - 1; toast("A page could not be opened."); return; }
      tab.wid = r.id;
    }
  }
  state.tool = null;
  entry.loading = true;
  host.send({ t: "nav", id: tab.wid, url, upgrade: !!opts.upgrade });
  mo.setPage(0);
  flashLoad();
  renderAll();
}
function search(q) {
  q = String(q || "").trim();
  if (!q) return;
  RECENT = [q, ...RECENT.filter(s => s.toLowerCase() !== q.toLowerCase())].slice(0, 10);
  host.send({ t: "search.recent", q });
  openWeb(ENGINES[engineId()].url(q));
}
const looksLikeURL = v =>
  /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(v) ||
  /^localhost(:\d+)?([/?#].*)?$/i.test(v) || /^https?:\/\//i.test(v);
function openSettings() {
  if (cur().kind === "settings") return;
  state.setRoot = true; state.setQuery = "";
  navigate({ kind: "settings", title: "Settings", url: "browser://settings" });
}
function openAbout() {
  if (cur().kind === "about") return;
  navigate({ kind: "about", title: "About Paper", url: "browser://about" });
}
function openList(key) {
  if (cur().kind === "list" && cur().list === key) return;
  const title = key === "downloads" ? "Downloads" : key === "history" ? "History" : "Bookmarks";
  navigate({ kind: "list", title, url: "browser://" + key, list: key });
}
function goAddress(v) {
  v = String(v || "").trim();
  if (!v) return;
  const low = v.toLowerCase();
  if (["settings", "about:settings", "about:preferences", "browser://settings"].includes(low)) { openSettings(); return; }
  if (["about", "about:browser", "about:paper", "browser://about"].includes(low)) { openAbout(); return; }
  if (low === "about:blank") { navigate(blank()); return; }
  const list = low.match(/^(?:about|browser:\/\/)(bookmarks|history|downloads)$/);
  if (list) { openList(list[1]); return; }
  if (/^(?:browser:\/\/|about:)/.test(low)) {
    navigate({ kind: "notice", title: "This address could not be opened", url: v,
      text: "Paper has no page at this address." });
    return;
  }
  if (looksLikeURL(v)) {
    /* With HTTPS-Only Mode the application tries the secure address first and falls back. */
    const typed = /^https?:\/\//i.test(v) ? v : "http://" + v;
    openWeb(typed, { upgrade: get("privacy.httpsOnly") });
  } else if (get("search.fromAddressBar")) {
    search(v);
  } else {
    navigate({ kind: "notice", title: "This address could not be opened", url: v,
      text: "Search from the address bar is turned off. Turn it on in Settings → Search, or enter a full address." });
  }
}
function newTab() {
  const tab = mkTab(get("home.newTab") === "blank" ? blank() : home());
  state.activeId = tab.id;
  state.tool = null;
  closeOverlays();
  renderAll();
}
function closeTab(id) {
  const i = state.tabs.findIndex(t => t.id === id);
  if (i < 0) return;
  const tab = state.tabs[i];
  mo.ghostOut($(`.tabcard[data-id="${id}"]`));
  if (tab.wid) host.send({ t: "tab.close", id: tab.wid });
  state.tabs.splice(i, 1);
  state.mru = state.mru.filter(x => x !== id);
  if (!state.tabs.length) mkTab(get("home.newTab") === "blank" ? blank() : home());
  if (state.activeId === id) {
    const next = state.tabs[Math.min(i, state.tabs.length - 1)];
    state.activeId = next.id;
    touch(next.id);
  }
  state.tool = null;
  closeModal(); closePop(); closeTools(); closeMenu();
  renderAll();
}
function selectTab(id) {
  if (state.activeId === id) { closeTabs(); return; }
  state.activeId = id;
  state.tool = null;
  touch(id);
  closeOverlays();
  renderAll();
}
function cycleTab(d) {
  if (state.tabs.length < 2) return;
  /* Tabs are cycled in the order they were last used. */
  const order = state.mru.filter(x => state.tabs.some(t => t.id === x));
  const i = order.indexOf(state.activeId);
  selectTab(order[(i - d + order.length) % order.length]);
}
/* Back and forward. On a web page the application's own history is used; internal pages sit on
   the tab's own stack above or below the web page. */
function goBack() {
  const tab = activeTab(), e = entryOf(tab);
  if (e.kind === "web" && e.canBack) {
    tab.stack.length = tab.h + 1;
    host.send({ t: "back", id: tab.wid });
    flashLoad();
    return true;
  } else if (tab.h > 0) {
    tab.h--;
    mo.setPage(-1);
    flashLoad();
    renderAll();
    return true;
  }
  return false;
}
function goForward() {
  const tab = activeTab(), e = entryOf(tab);
  if (e.kind === "web" && e.canFwd) {
    tab.stack.length = tab.h + 1;
    host.send({ t: "fwd", id: tab.wid });
    flashLoad();
    return true;
  } else if (tab.h < tab.stack.length - 1) {
    tab.h++;
    mo.setPage(1);
    flashLoad();
    renderAll();
    return true;
  }
  return false;
}
/* The Back button closes the topmost thing the interface opened. True when it closed something. */
function closeTop() {
  if (closeModal()) return true;
  if (closePop()) return true;
  if (closeTools()) return true;
  if (closeMenu()) return true;
  if (closeEdit()) return true;
  if (closeTabs()) return true;
  if (cur().kind === "settings" && !state.setRoot && !state.setQuery) {
    state.setRoot = true;
    renderContent();
    return true;
  }
  return false;
}
function reload() {
  const tab = activeTab();
  if (cur().kind === "web") { host.send({ t: "reload", id: tab.wid }); flashLoad(); }
  else renderAll();
  mo.spin($("#btn-reload svg"));
}
function stopLoad() { const tab = activeTab(); if (cur().kind === "web") host.send({ t: "stop", id: tab.wid }); }
function toggleBookmark() {
  const e = cur();
  if (e.kind !== "web") return;
  const r = host.send({ t: "bookmarks.toggle", url: e.url, title: e.title });
  const saved = !!r.saved;
  const h = hostOf(e.url);
  if (saved) BOOKMARKS.unshift({ t: e.title, u: displayUrl(e.url), url: e.url, k: (h[0] || "•").toUpperCase() });
  else BOOKMARKS = BOOKMARKS.filter(b => b.url !== e.url);
  toast(saved ? "Bookmark saved" : "Bookmark removed");
  if (state.pop === "site") paintSite();
  if (cur().kind === "list" && cur().list === "bookmarks") renderContent();
}

/* ------------------------------ Layout ------------------------------ */
/* The application puts the active page's WebView into the content area, above the interface.
   The page cannot be drawn over, so everything the interface floats above it (a sheet, the chip,
   a toast, a dialog, the editor, the tab switcher) is cut out of the page: the interface shows
   through the cut-out. This collects those rectangles. */
function floaters() {
  const out = [];
  const add = el => {
    if (!el || el.hidden) return;
    const b = el.getBoundingClientRect();
    if (b.width < 2 || b.height < 2) return;
    out.push({ x: b.left, y: b.top, w: b.width, h: b.height, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 });
  };
  /* The whole window: a layer that covers the page completely. */
  const all = () => out.push({ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight, r: 0 });
  if (state.pop) add($("#pop-" + state.pop));
  if (state.toolsOpen) add($("#tools-panel"));
  if (state.menuOpen) add($("#sheet-menu"));
  if (state.edit || state.tabsOpen || !$("#modal").hidden) all();
  add($("#chip"));
  $$("#toasts .toast").forEach(add);
  return out;
}
function updateAvoid() { reportLayout(); }
let layoutPending = false;
function reportLayout() {
  if (layoutPending) return;
  layoutPending = true;
  requestAnimationFrame(() => {
    layoutPending = false;
    const e = cur(), wid = activeWid();
    const c = $("#content").getBoundingClientRect();
    const holes = [];
    if (wid) for (const f of floaters()) {
      const x1 = Math.max(f.x, c.left), y1 = Math.max(f.y, c.top);
      const x2 = Math.min(f.x + f.w, c.right), y2 = Math.min(f.y + f.h, c.bottom);
      if (x2 - x1 > 2 && y2 - y1 > 2) holes.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1, r: f.r });
    }
    host.send({
      t: "layout", vw: window.innerWidth, vh: window.innerHeight, dpr: window.devicePixelRatio || 1, id: wid,
      rect: { x: c.left, y: c.top, w: c.width, h: c.height },
      holes, dim: state.pop || state.toolsOpen || state.menuOpen ? 0.5 : 0,
      overlay: !!(state.edit || state.tabsOpen || !$("#modal").hidden), title: e.title || ""
    });
  });
}

/* ------------------------------ Render: menu, home, tabs ------------------------------ */
function renderMenu() {
  if (!state.menuOpen) return;
  const e = cur();
  const rows = MENU.filter(n => n.id === "settings" || n.id === "about" || get("menu." + n.id)).map(n => {
    const current = (n.id === "settings" && e.kind === "settings") || (n.id === "about" && e.kind === "about") ||
      (e.kind === "list" && e.list === n.id);
    return `<button class="mrow" type="button" data-act="nav" data-nav="${n.id}"${current ? ' aria-current="true"' : ""}>${icon(n.icon)}<span>${n.name}</span></button>`;
  }).join("");
  $("#sheet-menu").innerHTML = `<div class="sheet-grab"></div>
    <div class="sheet-head"><span class="sheet-title">Paper</span>
      <button class="ibtn" type="button" data-act="menu-close" aria-label="Close menu">${icon("x")}</button></div>
    <div class="sheet-body mlist">${rows}</div>`;
}
function renderToday() {
  const list = $("#today-list");
  if (!list) return;
  $("#today").hidden = !get("home.today");
  const d = new Date(TODAY + "T00:00:00");
  $("#today-date").textContent = MONTHS[d.getMonth()].slice(0, 3) + " " + d.getDate();
  const tasks = (TASKS[TODAY] || []).filter(t => get("cal.showDone") || !t.done).map(t =>
    `<button class="today-item${t.done ? " done" : ""}" type="button" data-act="pop" data-pop="calendar" aria-expanded="false">
       ${icon(t.done ? "done" : "circle")}<span class="label">${esc(t.title)}</span>${t.time ? `<span class="when">${fmtTime(t.time)}</span>` : ""}
     </button>`).join("");
  const alarms = ALARMS.filter(a => a.on).map(a =>
    `<button class="today-item" type="button" data-act="pop" data-pop="alarms" aria-expanded="false">
       ${icon("bell")}<span class="label">${esc(a.label)}</span><span class="when">${fmtTime(a.time)}</span>
     </button>`).join("");
  list.innerHTML = tasks + alarms ||
    `<button class="today-item empty" type="button" data-act="pop" data-pop="calendar">Nothing planned. Tap to add a task.</button>`;
}
function favFor(e) {
  if (e.kind === "home") return icon("globe", "fav");
  if (e.kind === "settings") return icon("gear", "fav");
  if (e.kind === "about") return icon("info", "fav");
  if (e.kind === "blank") return icon("doc", "fav");
  if (e.kind === "notice") return icon("info", "fav");
  if (e.kind === "list") return icon(e.list === "downloads" ? "download" : e.list === "history" ? "history" : "bookmark", "fav");
  if (e.fav) return `<img class="fav" src="${esc(e.fav)}" alt="">`;
  return letter(e.k || "•");
}
function renderTabs() {
  $("#tabs").innerHTML = state.tabs.map(t => {
    const e = entryOf(t);
    return `<div class="tabcard" role="tab" data-act="select-tab" data-id="${t.id}" aria-selected="${t.id === state.activeId}">
      <div class="tc-head">${favFor(e)}<span class="tc-title">${esc(e.title)}</span>
        <button class="x" type="button" data-act="close-tab" data-id="${t.id}" aria-label="Close tab">${icon("x")}</button></div>
      <div class="tc-body">${favFor(e)}</div>
    </div>`;
  }).join("");
  const n = state.tabs.length;
  $("#ts-title").textContent = n === 1 ? "1 tab" : `${n} tabs`;
  $("#tabcount").textContent = String(n);
  $("#btn-tabs").setAttribute("aria-label", n === 1 ? "1 tab" : `${n} tabs`);
}
function syncToolbar() {
  const tab = activeTab(), e = entryOf(tab);
  const text = $("#pill-text");
  const label = e.kind === "web" ? (e.host || displayUrl(e.url))
    : e.kind === "home" ? "Search or enter address"
    : e.kind === "settings" ? "Settings" : e.kind === "about" ? "About Paper"
    : e.kind === "list" ? e.title : e.kind === "blank" ? "Blank page" : e.title || "";
  text.textContent = label;
  text.classList.toggle("placeholder", e.kind === "home");
  $("#btn-back").disabled = !canBack(tab);
  $("#btn-fwd").disabled = !canFwd(tab);
  const lead = $("#omni-lead"), shield = $("#omni-shield");
  const isSite = e.kind === "web";
  lead.classList.toggle("static", !isSite);
  lead.innerHTML = e.kind === "home" ? icon("search")
    : e.kind === "settings" ? icon("gear") : e.kind === "about" ? icon("info")
    : e.kind === "list" ? icon(e.list === "downloads" ? "download" : e.list === "history" ? "history" : "bookmark")
    : e.kind === "blank" ? icon("doc") : e.kind === "notice" ? icon("info")
    : /^https:/i.test(e.url) ? icon("lock") : icon("globe");
  const blocked = isSite ? state.blocked[tab.wid] || 0 : 0;
  shield.hidden = !blocked;
  if (blocked) {
    shield.className = "shield" + (get("privacy.etp") === "strict" ? " strict" : "");
    shield.title = `${blocked} blocked`;
    shield.innerHTML = icon("shield");
  }
  const busy = isSite && e.loading;
  const reloadBtn = $("#btn-reload");
  reloadBtn.dataset.act = busy ? "stop" : "reload";
  reloadBtn.setAttribute("aria-label", busy ? "Stop" : "Reload");
  reloadBtn.title = busy ? "Stop" : "Reload";
  reloadBtn.innerHTML = icon(busy ? "x" : "reload");
  $("#btn-tools").setAttribute("aria-pressed", String(state.toolsOpen));
}
function renderBanner() {
  const b = $("#banner");
  const was = !b.hidden;
  if (!state.banner || !state.banner.length) { if (was) mo.bannerOut(b); b.hidden = true; b.innerHTML = ""; return; }
  const list = state.banner.map(a => `${esc(a.label)} ${fmtTime(a.time)}`).join(", ");
  b.innerHTML = `${icon("bell")}<span class="msg">Missed while Paper was closed: ${list}</span>
    <button class="btn" type="button" data-act="banner-alarms">Show alarms</button>
    <button class="btn" type="button" data-act="banner-dismiss">Dismiss</button>`;
  b.hidden = false;
  if (!was) mo.bannerIn(b);
}

/* ------------------------------ Render: content ------------------------------ */
const engineBtn = () => {
  const e = ENGINES[engineId()];
  return `${e.logo}<span>${e.name}</span>${icon("chev", "chev")}`;
};
/* In the editor the engine is a round button with its mark. */
function renderEngineBtn() {
  const b = $("#engine-btn");
  if (!b) return;
  b.hidden = !get("home.engineLogo");
  b.innerHTML = ENGINES[engineId()].logo;
  b.title = "Search engine: " + ENGINES[engineId()].name;
}
function homeHTML() {
  const rows = ACTIONS.filter(a => get("home." + a.id));
  return `<div class="home">
    <h1 class="title">Paper</h1>
    <button class="searchpill" type="button" data-act="edit" data-mode="search" aria-label="Search the web">
      ${get("home.engineLogo") ? ENGINES[engineId()].logo : icon("search")}<span>Search the web</span></button>
    ${rows.length ? `<div class="quick">${rows.map(a =>
      `<button class="qbtn" type="button" data-act="action" data-id="${a.id}">${icon(a.icon)}<span>${a.name}</span></button>`).join("")}</div>` : ""}
    <section class="today" id="today" aria-label="Today"${get("home.today") ? "" : " hidden"}>
      <button class="today-head" type="button" data-act="pop" data-pop="calendar" aria-expanded="false">
        <span>Today</span><span id="today-date"></span>${icon("chev", "caret")}</button>
      <div id="today-list"></div>
    </section>
  </div>`;
}
const dlText = d => d.status === "downloading" ? `${d.size}${d.speed ? " · " + d.speed : ""} · ${Math.round(d.progress * 100)}%`
  : d.status === "done" ? `${d.size} · Completed`
  : d.status === "paused" ? `${d.size} · Paused`
  : d.status === "failed" ? (d.error || "Failed") : `${d.size} · Cancelled`;
function dlRow(d) {
  const btn = (kind, label) => `<button class="btn" type="button" data-act="dl-${kind}" data-id="${d.id}">${label}</button>`;
  const acts = d.status === "downloading" ? btn("pause", "Pause") + btn("cancel", "Cancel")
    : d.status === "paused" ? btn("retry", "Resume") + btn("remove", "Remove")
    : d.status === "done" ? btn("open", "Open") + btn("remove", "Remove")
    : btn("retry", "Retry") + btn("remove", "Remove");
  return `<div class="lrow${d.status === "failed" ? " failed" : ""}" id="dl-${d.id}">
    ${letter(d.k)}
    <div class="txt"><b>${esc(d.t)}</b><span class="u">${esc(dlText(d))}</span></div>
    ${d.status === "downloading" || d.status === "paused" ? `<div class="bar"><i style="width:${Math.round(d.progress * 100)}%"></i></div>` : ""}
    <div class="acts">${acts}</div>
  </div>`;
}
function listHTML(e) {
  if (e.list === "downloads") {
    return `<div class="listpage"><div class="list-head"><h2>Downloads</h2>
        <button class="btn" type="button" data-act="dl-folder">Open folder</button></div>
      ${DOWNLOADS.length ? DOWNLOADS.map(dlRow).join("") : `<div class="empty">No downloads yet.</div>`}
      <p class="note">Files that a page starts downloading are saved to the Downloads folder of this device.</p></div>`;
  }
  if (e.list === "bookmarks") {
    const rows = BOOKMARKS.map(b => `<div class="lrow click" role="button" tabindex="0" data-act="open-site" data-url="${esc(b.url || "https://" + b.u)}">
      ${letter(b.k)}
      <div class="txt"><b>${esc(b.t)}</b><span>${esc(b.u)}</span></div>
      <div class="acts"><button class="btn" type="button" data-act="bm-remove" data-url="${esc(b.url)}">Remove</button></div>
    </div>`).join("");
    return `<div class="listpage"><h2>Bookmarks</h2>${rows || `<div class="empty">No bookmarks yet.</div>`}
      <p class="note">Save a page from the lock in the address bar.</p></div>`;
  }
  const rows = HISTORY.map(h => {
    const h2 = hostOf(h.url);
    return `<div class="lrow click" role="button" tabindex="0" data-act="open-site" data-url="${esc(h.url)}">
      ${letter((h2[0] || "•").toUpperCase())}
      <div class="txt"><b>${esc(h.title || h2)}</b><span>${esc(displayUrl(h.url))}</span></div>
      ${h.time ? `<span class="when">${esc(fmtWhen(h.time))}</span>` : ""}
    </div>`;
  }).join("");
  return `<div class="listpage"><h2>History</h2>${rows || `<div class="empty">No history yet.</div>`}
    <button class="btn" type="button" data-act="history-clear">Clear all history</button>
    <p class="note">History is kept on this device only. Clear it in Settings → Local data.</p></div>`;
}
function aboutHTML() {
  return `<div class="pagecard">${icon("globe", "notice-icon")}
    <h2>Paper</h2><p class="url">Version ${esc(state.version)}</p>
    <dl class="kv about-kv">
      <dt>Engine</dt><dd>${esc(state.engineName)}</dd>
      <dt>Platform</dt><dd>${esc(state.platform)}</dd>
      <dt>Data</dt><dd>Settings, history, bookmarks, calendar and alarms are kept on this device only.</dd>
    </dl></div>`;
}
function noticeHTML(e) {
  return `<div class="pagecard">${icon("info", "notice-icon")}
    <h2>${esc(e.title)}</h2><p class="url">${esc(e.url)}</p>
    <p class="msg">${esc(e.text)}</p></div>`;
}
const blankHTML = () => `<div class="blank">Blank page</div>`;
let pageKey = "";
function renderContent() {
  const tab = activeTab(), e = entryOf(tab);
  const w = $("#zoomwrap"), c = $("#content");
  const key = [tab.id, tab.h, e.kind, e.url || "", e.list || "", tab.wid || 0].join("|");
  const changed = key !== pageKey, dir = mo.takePage();
  pageKey = key;
  c.classList.toggle("hole", e.kind === "web");
  c.dataset.kind = e.kind;
  w.className = "zoomwrap" + (e.kind === "settings" ? " wide" : "");
  w.innerHTML = e.kind === "home" ? homeHTML()
    : e.kind === "list" ? listHTML(e)
    : e.kind === "settings" ? settingsHTML()
    : e.kind === "about" ? aboutHTML()
    : e.kind === "blank" ? blankHTML()
    : e.kind === "notice" ? noticeHTML(e) : "";
  if (e.kind === "home") renderToday();
  if (e.kind === "settings") {
    syncSettingsUI();
    if (state.setQuery) filterSettings(state.setQuery);
  }
  if (changed && e.kind !== "web") {
    const root = w.firstElementChild;
    if (e.kind === "home" && !tab.seen) { tab.seen = true; mo.homeIn(root); }
    else mo.pageIn(root, dir);
  }
  renderTools();
  renderChip();
}
/* The tools sheet. A tool is started from it; the sheet closes at once so the page is in reach. */
function renderTools() {
  if (!state.toolsOpen) return;
  const panel = $("#tools-panel");
  const enabled = cur().kind === "web";
  const tools = TOOLS.filter(t => get("tools." + t.id));
  const rows = tools.map(t => `<button class="tool" type="button" data-act="tool" data-tool="${t.id}"
      ${enabled ? "" : "disabled"} aria-current="${state.tool === t.id}">${icon(t.icon)}<span>${t.name}</span></button>`).join("");
  const desc = !tools.length ? "All tools are turned off. Turn them on in Settings."
    : !enabled ? "Open a web page to use the tools. On this page there is nothing to inspect."
    : "A tool reads the page. Pickers wait for you to tap something on the page.";
  panel.innerHTML = `<div class="sheet-grab"></div>
    <div class="sheet-head"><span class="sheet-title">Page tools</span>
      <button class="ibtn" type="button" data-act="toggle-tools" aria-label="Close tools">${icon("x")}</button></div>
    <div class="sheet-body">${rows}<p class="tp-desc">${desc}</p></div>`;
}
/* While a tool is at work a small chip sits over the page, with a way to cancel it. */
function renderChip() {
  const chip = $("#chip");
  const t = state.tool && cur().kind === "web" ? TOOLS.find(x => x.id === state.tool) : null;
  if (!t) {
    if (!chip.hidden) { chip.hidden = true; chip.innerHTML = ""; updateAvoid(); }
    return;
  }
  const hint = PICKERS.includes(t.id) ? " · tap the page" : "…";
  chip.innerHTML = `${icon(t.icon)}<span>${esc(t.name)}${hint}</span>
    <button class="linkbtn" type="button" data-act="tool-cancel">Cancel</button>`;
  const was = chip.hidden;
  chip.hidden = false;
  if (was) mo.toastIn(chip);
  updateAvoid();
}
function renderAll() {
  renderTabs(); renderContent(); syncToolbar(); renderBanner(); renderMenu();
  updateAvoid();
  saveSession();
}

/* ------------------------------ Session ------------------------------ */
/* "Open Paper with: Previous tabs" restores the tabs that were open. */
let sessionTimer = 0;
function saveSession() {
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(() => {
    const tabs = state.tabs.map(t => {
      const e = entryOf(t);
      return { kind: e.kind === "web" ? "web" : e.kind, url: e.url || "", list: e.list || "", title: e.title || "" };
    });
    host.send({ t: "session.save", tabs, active: Math.max(0, state.tabs.findIndex(t => t.id === state.activeId)) });
  }, 600);
}
function restoreSession(saved) {
  saved.forEach(s => {
    if (s.kind === "web" && s.url) {
      const tab = mkTab({ kind: "web", title: s.title || displayUrl(s.url), url: s.url, host: hostOf(s.url),
        k: (hostOf(s.url)[0] || "•").toUpperCase(), loading: true, progress: 0, canBack: false, canFwd: false, fav: null });
      const r = host.send({ t: "tab.new" });
      if (r.id) { tab.wid = r.id; host.send({ t: "nav", id: r.id, url: s.url }); }
    } else if (s.kind === "list" && ["bookmarks", "history", "downloads"].includes(s.list)) {
      mkTab({ kind: "list", title: s.title || s.list, url: "browser://" + s.list, list: s.list });
    } else if (s.kind === "settings") mkTab({ kind: "settings", title: "Settings", url: "browser://settings" });
    else if (s.kind === "about") mkTab({ kind: "about", title: "About Paper", url: "browser://about" });
    else if (s.kind === "blank") mkTab(blank());
    else mkTab(home());
  });
  const tab = state.tabs[Math.min(saved.length - 1, Math.max(0, boot.session.active || 0))];
  if (tab) state.activeId = tab.id;
}

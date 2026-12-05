"use strict";
/* The Settings page: thirteen panes in two groups. On a phone it is a list of categories; a
   category opens its pane. Every control here changes the browser. */

const tag = t => `<span class="tag">${t}</span>`;
const stext = (label, desc) => `<div class="set-text">${label ? `<span class="set-label">${label}</span>` : ""}${desc ? `<span class="set-desc">${desc}</span>` : ""}</div>`;
const sw = (key, label, desc) => `<div class="set-row" data-key="${key}">${stext(label, desc)}
    <button class="switch" type="button" role="switch" aria-checked="${get(key)}" aria-label="${label}" data-act="set-toggle" data-key="${key}"></button></div>`;
/* A switch for something that is planned but not built yet: shown, but not operable. */
const swPlanned = (key, label, desc) => `<div class="set-row" data-key="${key}">${stext(label + tag("Planned"), desc)}
    <button class="switch" type="button" role="switch" aria-checked="false" aria-label="${label}" disabled></button></div>`;
const sel = (key, label, desc, opts) => `<div class="set-row" data-key="${key}">${stext(label, desc)}
    <select class="set-select" data-key="${key}" aria-label="${label}">${opts.map(([v, t]) => `<option value="${v}"${String(get(key)) === String(v) ? " selected" : ""}>${t}</option>`).join("")}</select></div>`;
const stat = (label, desc, value, id = "") => `<div class="set-row">${stext(label, desc)}<span class="set-val"${id ? ` id="${id}"` : ""}>${value}</span></div>`;
const btnRow = (label, desc, text, act, extra = "") => `<div class="set-row">${stext(label + extra, desc)}
    <button class="btn" type="button" data-act="${act}">${text}</button></div>`;
const G = (title, desc, rows) => `<section class="set-group"><h3>${title}</h3>${desc ? `<p class="set-gdesc">${desc}</p>` : ""}${rows.join("")}</section>`;
const homeKeys = ACTIONS.map(a => "home." + a.id).join(",");
const menuItems = MENU.filter(n => n.id !== "settings");
const menuKeys = menuItems.map(n => "menu." + n.id).join(",");
const countRow = (group, keys, total) => `<div class="set-row plain"><div class="set-text"><span class="set-desc" id="count-${group}"></span></div>
    <button class="btn" type="button" id="reset-${group}" data-act="set-reset" data-keys="${keys}">Reset (${total})</button></div>`;

const PANES = [
  { id: "home", group: "Interface", title: "Home", html: () =>
    G("Shortcuts", "Choose what appears under the search box. A hidden page can still be opened from the address bar, for example browser://bookmarks.", [
      sw("home.bookmarks", "Bookmarks"),
      sw("home.history", "History"),
      sw("home.downloads", "Downloads"),
      sw("home.settings", "Settings"),
      countRow("home", homeKeys, ACTIONS.length)
    ]) +
    G("Today", "", [
      sw("home.today", "Show today's tasks and alarms", "The list under the shortcuts on the home page.")
    ]) +
    G("Search box", "", [
      sw("home.engineLogo", "Show the search engine", "The engine's mark sits in the search box. Turn this off for a plain box.")
    ]) +
    G("New tabs", "", [
      sel("home.newTab", "New tabs open", "", [["home", "Home page"], ["blank", "Blank page"]])
    ]) },
  { id: "menu", group: "Interface", title: "Menu", html: () =>
    G("Menu items", "Choose what the menu shows. Settings is always there. Page tools, Calendar and Alarms also have their own buttons.", [
      sw("menu.newtab", "New tab"),
      sw("menu.bookmarks", "Bookmarks"),
      sw("menu.history", "History"),
      sw("menu.downloads", "Downloads"),
      sw("menu.tools", "Page tools"),
      sw("menu.calendar", "Calendar"),
      sw("menu.alarms", "Alarms"),
      sw("menu.about", "About Paper"),
      countRow("menu", menuKeys, menuItems.length)
    ]) },
  { id: "tools", group: "Interface", title: "Page tools", html: () =>
    G("Tools", "Choose which tools appear when you tap the tools button.", TOOLS.map(t => sw("tools." + t.id, t.name, t.desc))) },
  { id: "calendar", group: "Interface", title: "Calendar", html: () =>
    G("Calendar", "", [
      sel("cal.firstDay", "First day of the week", "", [[0, "Sunday"], [1, "Monday"]]),
      sel("cal.timeFormat", "Time format", "Applies to the home page, the calendar and the alarms.", [[24, "24-hour"], [12, "12-hour"]]),
      sel("cal.reminder", "Default reminder", "Shown next to the time of an open task in the calendar.", [[0, "None"], [10, "10 minutes before"], [30, "30 minutes before"], [60, "1 hour before"]])
    ]) +
    G("Tasks", "", [
      sw("cal.showDone", "Show completed tasks", "Completed tasks appear on the home page and in the calendar."),
      btnRow("Delete completed tasks", "Removes every completed task from the calendar.", "Delete", "cal-clear-done")
    ]) },
  { id: "alarms", group: "Interface", title: "Alarms", html: () =>
    G("Alarms", "", [
      sel("alarms.snooze", "Default snooze", "Used by the Snooze button when an alarm rings. Use the bell in Alarms to make one ring.", [[5, "5 minutes"], [10, "10 minutes"], [15, "15 minutes"]]),
      sel("alarms.sound", "Alarm sound", "", [["default", "Default"], ["none", "None"]]),
      sel("alarms.missed", "Missed alarms", "What to do with an alarm that was due while Paper was closed and alarms were not running in the background.", [["show", "Show when Paper opens"], ["discard", "Discard"]])
    ]) +
    G("When Paper is closed", "", [
      sw("alarms.background", "Run alarms while Paper is closed", "Alarms ring as a notification with Snooze and Dismiss buttons when the app is not open.")
    ]) },
  { id: "data", group: "Interface", title: "Local data", html: () =>
    G("Data on this device", "Calendar, tasks and alarms are stored only on this device. Nothing is uploaded.", [
      btnRow("Calendar and tasks", "Save a copy as a calendar file.", "Export…", "data-export"),
      btnRow("Browsing data", "History, recent sites and recent searches. Bookmarks and downloads are kept.", "Clear…", "data-clear")
    ]) +
    G("Diagnostics", "", [
      `<div class="set-row"><div class="set-text"><span class="set-desc" id="diag-status"></span></div></div>`
    ]) },
  { id: "general", group: "Browser", title: "General", html: () =>
    G("Start-up", "", [
      sel("general.startup", "Open Paper with", "Applies when the app is opened again after being closed.", [["home", "Home page"], ["blank", "Blank page"], ["session", "Previous tabs"]])
    ]) +
    G("Updates", "Paper does not update itself yet. New versions are published as downloads.", [
      swPlanned("updates.auto", "Install updates automatically", "A pending update would be installed when Paper opens."),
      btnRow("Check for updates", "Shows the version of this copy.", "Check", "update-check")
    ]) },
  { id: "search", group: "Browser", title: "Search", html: () =>
    G("Search", "", [
      sel("search.engine", "Default search engine", "Used by the search box and the address bar.", Object.values(ENGINES).map(e => [e.id, e.name])),
      sw("search.suggestions", "Show search suggestions", "Recent searches and suggestions appear as you type."),
      sw("search.remoteSuggestions", "Include suggestions from the search engine", "What you type is sent to the search engine while you type. Recent searches are always kept on this device."),
      sw("search.fromAddressBar", "Search from the address bar", "Typing words in the address bar searches with the default engine.")
    ]) +
    G("Search engines", "", [
      btnRow("Manage search engines", "Choose which engines appear in the search engine list.", "Manage…", "eng-manage")
    ]) },
  { id: "privacy", group: "Browser", title: "Privacy & Security", html: () =>
    G("Tracking protection", "Blocks requests to known trackers that follow you across sites. Strict also blocks requests and frames from other sites; Custom blocks frames only. Open a page and tap the lock in the address bar to see the current state.", [
      sel("privacy.etp", "Protection level", "", [["standard", "Standard"], ["strict", "Strict"], ["custom", "Custom"]])
    ]) +
    G("Website privacy preferences", "", [
      sw("privacy.gpc", "Tell sites not to sell or share my data", "Sends the Global Privacy Control signal to every page."),
      sw("privacy.httpsOnly", "HTTPS-Only Mode", "Try to load every site over HTTPS. A site without HTTPS is opened over the plain address.")
    ]) +
    G("Cookies and site data", "", [
      sw("privacy.clearOnExit", "Delete cookies and site data when Paper is closed", "")
    ]) },
  { id: "appearance", group: "Browser", title: "Appearance", html: () =>
    G("Theme", "", [
      stat("Theme", "The only theme in this build.", "Dark")
    ]) +
    G("Density", "", [
      sel("appearance.density", "Density", "Compact reduces the height of the address bar and the toolbar.", [["normal", "Normal"], ["compact", "Compact"]])
    ]) +
    G("Full screen", "", [
      sw("appearance.fullscreen", "Hide the status and navigation bars", "The app uses the whole screen. Swipe from an edge to bring the bars back.")
    ]) },
  { id: "downloads", group: "Browser", title: "Downloads", html: () =>
    G("Downloads", "Open a link to a file to see these settings at work.", [
      stat("Save files to", "The Downloads folder of this device.", "Downloads"),
      sw("downloads.ask", "Ask before downloading", "Asks for confirmation before each download starts.")
    ]) },
  { id: "accessibility", group: "Browser", title: "Accessibility", html: () =>
    G("Zoom", "", [
      sel("a11y.zoom", "Page zoom", "Scales the pages of the browser. Also available from the lock in the address bar.", ZOOMS.map(z => [z, z + "%"]))
    ]) +
    G("Motion", "", [
      sw("a11y.reduceMotion", "Reduce motion", "Turn off animations in Paper's interface.")
    ]) +
    G("Keyboard", "", [
      sw("a11y.focus", "Always show focus indicators", "Show a ring around the focused control even when using a mouse."),
      sel("a11y.popups", "Pop-up animation", "How sheets and dialogs appear.", [["fade", "Fade in"], ["grow", "Grow from the button"], ["none", "No animation"]])
    ]) },
  { id: "about", group: "Browser", title: "About Paper", html: () =>
    G("Paper", "", [
      stat("Name", "", "Paper"),
      stat("Version", "", esc(state.version), "about-version"),
      stat("Engine", "", esc(state.engineName)),
      stat("Platform", "", esc(state.platform))
    ]) +
    G("License", "", [
      stat("License", "Paper is free software under the GNU General Public License version 3.", "GPL-3.0")
    ]) }
];

const paneTitle = id => (PANES.find(p => p.id === id) || { title: "Settings" }).title;
function settingsHTML() {
  const groups = ["Interface", "Browser"].map(g =>
    `<div class="set-catgroup">${g}</div>` +
    PANES.filter(p => p.group === g).map(p =>
      `<button class="set-cat" type="button" data-act="set-cat" data-pane="${p.id}"><span>${p.title}</span>${icon("chev", "caret")}</button>`).join("")).join("");
  return `<div class="settings" id="settings" data-fresh="1" data-root="${state.setRoot ? "1" : "0"}">
    <header class="set-head">
      <button class="ibtn set-back" type="button" data-act="set-back" aria-label="Back to the settings list">${icon("back")}</button>
      <h1 id="set-title">${esc(state.setRoot ? "Settings" : paneTitle(state.setPane))}</h1>
    </header>
    <div class="set-find">${icon("search")}<input id="set-find" type="search" placeholder="Find in Settings"
        value="${esc(state.setQuery)}" aria-label="Find in Settings" autocomplete="off" spellcheck="false"></div>
    <p class="set-results" id="set-results" hidden></p>
    <div class="set-main">
      <nav class="set-cats" aria-label="Settings categories">${groups}</nav>
      <div class="set-panes" id="set-panes">
        ${PANES.map(p => `<section class="set-pane" data-pane="${p.id}"${p.id === state.setPane ? "" : " hidden"}>${p.html()}</section>`).join("")}
      </div>
    </div>
  </div>`;
}
function showPane(id) {
  state.setPane = id;
  state.setRoot = false;
  const root = $("#settings");
  if (!root) return;
  root.dataset.root = "0";
  let pane = null;
  $$(".set-pane", root).forEach(p => { p.hidden = p.dataset.pane !== id; if (!p.hidden) pane = p; });
  $("#set-title").textContent = paneTitle(id);
  const main = $(".set-main", root);
  /* Only scroll to the top when coming from the category list, not when re-entering a pane. */
  if (root.dataset.prevRoot === "1") main.scrollTop = 0;
  root.dataset.prevRoot = "0";
  mo.paneIn(pane);
  /* Make sure the pane is reachable: focus the first interactive control. */
  requestAnimationFrame(() => {
    const first = pane?.querySelector("button, select, input");
    if (first) first.focus({ preventScroll: true });
  });
}
function filterSettings(q) {
  state.setQuery = q;
  const root = $("#settings");
  if (!root) return;
  const ql = q.trim().toLowerCase();
  let total = 0;
  root.classList.toggle("searching", !!ql);
  $$(".set-pane", root).forEach(p => {
    let any = false;
    $$(".set-group", p).forEach(g => {
      let hit = false;
      $$(".set-row", g).forEach(r => {
        const m = !!ql && r.textContent.toLowerCase().includes(ql);
        r.classList.toggle("match", m);
        hit = hit || m;
        if (m) total++;
      });
      g.classList.toggle("has-match", hit);
      any = any || hit;
    });
    p.hidden = ql ? !any : p.dataset.pane !== state.setPane;
  });
  const res = $("#set-results");
  if (res) {
    res.hidden = !ql;
    res.textContent = ql ? `${total} ${total === 1 ? "setting" : "settings"} for “${q.trim()}”` : "";
  }
  $("#set-title").textContent = "Settings";
}
const lastCount = { home: null, menu: null };
function syncSettingsUI() {
  const root = $("#settings");
  if (!root) return;
  $$(".switch[data-key]", root).forEach(b => b.setAttribute("aria-checked", String(get(b.dataset.key))));
  $$(".set-select[data-key]", root).forEach(s => { s.value = String(get(s.dataset.key)); });
  const hs = ACTIONS.filter(a => get("home." + a.id)).length;
  const ss = menuItems.filter(n => get("menu." + n.id)).length;
  const fresh = root.dataset.fresh === "1";
  root.dataset.fresh = "";
  const hc = $("#count-home");
  if (hc) { hc.innerHTML = `<b class="num">${hs}</b> of ${ACTIONS.length} shortcuts shown`; mo.count($(".num", hc), hs, "", fresh ? null : lastCount.home); lastCount.home = hs; }
  const sc = $("#count-menu");
  if (sc) { sc.innerHTML = `<b class="num">${ss}</b> of ${menuItems.length} items shown`; mo.count($(".num", sc), ss, "", fresh ? null : lastCount.menu); lastCount.menu = ss; }
  const hr = $("#reset-home"); if (hr) hr.disabled = homeKeys.split(",").every(k => get(k) === DEFAULTS[k]);
  const sr = $("#reset-menu"); if (sr) sr.disabled = menuKeys.split(",").every(k => get(k) === DEFAULTS[k]);
  const dg = $("#diag-status");
  if (dg) dg.textContent = "Nothing is sent from this browser.";
  const av = $("#about-version");
  if (av) av.textContent = state.version;
}
function applySettings() {
  if (state.tool && !get("tools." + state.tool)) state.tool = null;
  const app = $("#app");
  app.classList.toggle("compact", get("appearance.density") === "compact");
  app.classList.toggle("focus-always", get("a11y.focus"));
  app.classList.toggle("reduce-motion", get("a11y.reduceMotion"));
  mo.setPopups(get("a11y.popups"));
  mo.setReduce(get("a11y.reduceMotion"));
  $("#zoomwrap").style.setProperty("--z", get("a11y.zoom") / 100);
  renderEngineBtn();
  renderToday(); renderTabs(); renderTools(); renderChip(); syncToolbar(); renderBanner(); renderMenu();
  if (state.pop === "calendar") paintCalendar();
  if (state.pop === "alarms") paintAlarms();
  if (state.pop === "site") paintSite();
  syncSettingsUI();
  updateAvoid();
}

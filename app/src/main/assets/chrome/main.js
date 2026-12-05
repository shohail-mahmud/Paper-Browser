"use strict";
/* Events, messages from the application, and start-up. */

function act(el) {
  const a = el.dataset.act;
  switch (a) {
    case "new-tab": newTab(); break;
    case "close-tab": closeTab(el.dataset.id); break;
    case "select-tab": selectTab(el.dataset.id); break;
    case "tabs-toggle": openTabs(); break;
    case "back": goBack(); break;
    case "fwd": goForward(); break;
    case "reload": reload(); break;
    case "stop": stopLoad(); break;
    case "edit": openEdit(el.dataset.mode === "search" ? "search" : "address"); break;
    case "edit-cancel": closeEdit(); break;
    case "menu": openMenu(); break;
    case "menu-close": closeMenu(); break;
    case "scrim": closeTop(); break;
    case "nav": {
      const id = el.dataset.nav;
      closeMenu(); closePop(); closeTools();
      if (id === "newtab") newTab();
      else if (id === "tools") openTools();
      else if (id === "calendar") openPop("calendar");
      else if (id === "alarms") openPop("alarms");
      else if (id === "settings") openSettings();
      else if (id === "about") openAbout();
      else {
        if (id === "history") {
          const resp = host.send({ t: "history.sync" });
          if (resp && resp.items) HISTORY = resp.items;
        }
        openList(id);
      }
      break;
    }
    case "action": {
      const id = el.dataset.id;
      if (id === "settings") openSettings(); else openList(id);
      break;
    }
    case "toggle-tools": openTools(); break;
    case "tool": runTool(el.dataset.tool); break;
    case "tool-cancel": cancelTool(); break;
    case "pop": openPop(el.dataset.pop); break;
    case "pop-close": closePop(); break;
    case "site-info": if (cur().kind === "web") openPop("site"); break;
    case "engine-open": toggleEngineMenu(el); break;
    case "engine-pick": pickEngine(el.dataset.engine); break;
    case "a-row": pickA(Number(el.dataset.i)); break;
    case "recent-delete": {
      el.closest(".drop-row")?.remove();
      deleteRecent(Number(el.dataset.i));
      break;
    }
    case "a-foot": submitEdit(); break;
    case "cal-prev": state.cal.m--; if (state.cal.m < 0) { state.cal.m = 11; state.cal.y--; } paintCalendar(); mo.slide($(".cal-grid"), -1); break;
    case "cal-next": state.cal.m++; if (state.cal.m > 11) { state.cal.m = 0; state.cal.y++; } paintCalendar(); mo.slide($(".cal-grid"), 1); break;
    case "cal-today": { const [y, m] = TODAY.split("-").map(Number); state.cal = { y, m: m - 1, sel: TODAY }; paintCalendar(); mo.slide($(".cal-grid"), 1); break; }
    case "cal-day": state.cal.sel = el.dataset.date; paintCalendar(); break;
    case "task": host.send({ t: "task.toggle", id: el.dataset.id }); break;
    case "cal-clear-done": deleteCompleted(); break;
    case "alarm-toggle": host.send({ t: "alarm.toggle", id: el.dataset.id }); mo.nudge(el); break;
    case "alarm-new": state.alarmForm = true; paintAlarms(); { const f = $("#alarm-time"); if (f) f.focus(); } mo.expand($("#alarm-form")); break;
    case "alarm-cancel": state.alarmForm = false; paintAlarms(); break;
    case "alarm-test": host.send({ t: "alarm.test", id: el.dataset.id }); break;
    case "dl-folder": host.send({ t: "download.openFolder" }); break;
    case "dl-pause": downloadAction("pause", el.dataset.id); break;
    case "dl-open": downloadAction("open", el.dataset.id); break;
    case "dl-cancel": downloadAction("cancel", el.dataset.id); break;
    case "dl-retry": downloadAction("retry", el.dataset.id); break;
    case "dl-remove": downloadAction("remove", el.dataset.id); break;
    case "open-site": openWeb(el.dataset.url); break;
    case "bm-toggle": toggleBookmark(); break;
    case "bm-remove":
      host.send({ t: "bookmarks.remove", url: el.dataset.url });
      BOOKMARKS = BOOKMARKS.filter(b => b.url !== el.dataset.url);
      mo.ghostOut(el.closest(".lrow"));
      setTimeout(renderContent, 170);
      break;
    case "history-clear": {
      host.send({ t: "history.clear" });
      HISTORY = [];
      renderContent();
      toast("History cleared");
      break;
    }
    case "data-export": exportCalendar(); break;
    case "data-clear": clearBrowsingData(); break;
    case "clear-site": closePop(); host.send({ t: "site.clear" }); toast("Cookies and site data cleared"); break;
    case "eng-manage": manageEngines(); break;
    case "eng-toggle": {
      const id = el.dataset.engine, on = engineList();
      setEngineList(on.includes(id) ? on.filter(x => x !== id) : on.concat(id));
      el.setAttribute("aria-checked", String(!on.includes(id)));
      break;
    }
    case "eng-default":
      setSetting("search.engine", el.dataset.engine);
      if (!engineList().includes(el.dataset.engine)) setEngineList(engineList().concat(el.dataset.engine));
      applySettings();
      manageEngines();
      break;
    case "update-check": checkUpdates(); break;
    case "zoom-in": stepZoom(1); break;
    case "zoom-out": stepZoom(-1); break;
    case "zoom-reset": setSetting("a11y.zoom", 100); applySettings(); break;
    case "banner-dismiss": state.banner = null; renderBanner(); break;
    case "banner-alarms": state.banner = null; renderBanner(); openPop("alarms"); break;
    case "modal-close": closeModal(); break;
    case "modal-btn": {
      const b = state.modal && state.modal.buttons[Number(el.dataset.i)];
      if (b) { if (b.act) b.act(); if (!b.keep) closeModal(); }
      break;
    }
    case "set-cat": {
      if (state.setQuery) { state.setQuery = ""; const f = $("#set-find"); if (f) f.value = ""; filterSettings(""); }
      showPane(el.dataset.pane);
      break;
    }
    case "set-back":
      state.setRoot = true; state.setQuery = "";
      const root = $("#settings");
      if (root) root.dataset.prevRoot = "1";
      const main = $(".set-main", root);
      if (main) main.scrollTop = 0;
      renderContent();
      break;
    case "set-toggle":
      setSetting(el.dataset.key, !get(el.dataset.key));
      applySettings();
      mo.nudge(el);
      break;
    case "set-reset": {
      const keys = el.dataset.keys.split(",");
      host.send({ t: "settings.reset", keys });
      keys.forEach(k => { settings[k] = DEFAULTS[k]; });
      applySettings();
      break;
    }
    case "asset-save": host.send({ t: "download.start", url: el.dataset.url, name: el.dataset.name }); break;
  }
}

document.addEventListener("click", e => {
  if (e.target.id === "modal") { closeModal(); return; }
  if (e.target.classList && e.target.classList.contains("toast")) { e.target.remove(); updateAvoid(); return; }
  const el = e.target.closest("[data-act]");
  if (!el) return;
  act(el);
});
document.addEventListener("mousedown", e => {
  /* The search engine list closes when the editor is tapped somewhere else. */
  const m = $("#engine-menu");
  if (m && !m.hidden && !e.target.closest("#engine-menu") && !e.target.closest("#engine-btn")) {
    m.hidden = true;
    $("#engine-btn").setAttribute("aria-expanded", "false");
  }
});

function focusAddress() { openEdit("address"); }
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    const ae = document.activeElement;
    if (ae && ae.id === "set-find" && ae.value) { ae.value = ""; filterSettings(""); return; }
    closeTop();
    if (ae && ae.blur) ae.blur();
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && e.key === "Tab") { e.preventDefault(); cycleTab(e.shiftKey ? -1 : 1); return; }
  if (mod && k === "l") { e.preventDefault(); focusAddress(); return; }
  if (mod && k === "t") { e.preventDefault(); newTab(); return; }
  if (mod && k === "w") { e.preventDefault(); closeTab(state.activeId); return; }
  if ((mod && k === "r") || e.key === "F5") { e.preventDefault(); reload(); return; }
  if (mod && k === "d") { e.preventDefault(); toggleBookmark(); return; }
  if (e.key === "F6") { e.preventDefault(); focusAddress(); return; }
  if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); goBack(); return; }
  if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); goForward(); return; }
});
document.addEventListener("keydown", e => {
  const t = e.target;
  if (e.key === "Enter" && t.closest && t.closest(".modal") && t.tagName === "INPUT") {
    const b = $(".modal .btn.primary");
    if (b) { e.preventDefault(); b.click(); }
    return;
  }
  if (e.key === "Enter" && t.dataset && t.dataset.act === "open-site") { e.preventDefault(); openWeb(t.dataset.url); return; }
  if (t.id === "addr") {
    if (e.key === "ArrowDown") { e.preventDefault(); if (!aState.open) openA(); else move(aState, 1, $("#addr-drop")); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (aState.open) move(aState, -1, $("#addr-drop")); }
    else if (e.key === "Enter") { e.preventDefault(); if (aState.open && aState.active >= 0) pickA(aState.active); else submitEdit(); }
  }
});
document.addEventListener("input", e => {
  if (e.target.id === "addr") openA();
  if (e.target.id === "set-find") filterSettings(e.target.value);
});
document.addEventListener("change", e => {
  const t = e.target;
  if (!t.classList || !t.classList.contains("set-select") || !t.dataset.key) return;
  const k = t.dataset.key;
  setSetting(k, NUM_KEYS.has(k) ? Number(t.value) : t.value);
  applySettings();
});
document.addEventListener("submit", e => {
  const id = e.target.id;
  if (id === "alarm-form") {
    e.preventDefault();
    const time = $("#alarm-time").value || "10:00";
    const label = $("#alarm-label").value.trim() || "Alarm";
    state.alarmForm = false;
    host.send({ t: "alarm.add", time, label });
    toast(`Alarm set for ${fmtTime(time)}`);
  } else if (id === "task-form") {
    e.preventDefault();
    const title = $("#task-title").value.trim();
    if (!title) return;
    host.send({ t: "task.add", date: state.cal.sel, title, time: $("#task-time").value || "" });
  }
});

/* ------------------------------ Messages from the application ------------------------------ */
function onTab(t) {
  const tab = state.tabs.find(x => x.wid === t.id);
  if (!tab) return;
  const e = webEntry(tab);
  if (!e) return;
  Object.assign(e, { title: t.title, url: t.url, host: t.host, k: t.k, loading: t.loading, progress: t.progress,
                     canBack: t.canBack, canFwd: t.canFwd, fav: t.fav });
  renderTabs();
  if (tab.id === state.activeId) { syncToolbar(); renderTools(); renderChip(); reportLayout(); }
  saveSession();
}
function openInNewTab(url) {
  if (!url) return;
  const r = host.send({ t: "tab.new" });
  if (!r.id) return;
  const h = hostOf(url);
  const tab = mkTab({ kind: "web", title: displayUrl(url), url, host: h, k: (h[0] || "•").toUpperCase(),
                      loading: true, progress: 0, canBack: false, canFwd: false, fav: null }, r.id);
  state.activeId = tab.id;
  state.tool = null;
  closeOverlays();
  host.send({ t: "nav", id: r.id, url });
  renderAll();
}
function onShortcut(name) {
  switch (name) {
    case "newTab": newTab(); break;
    case "closeTab": closeTab(state.activeId); break;
    case "focusAddress": host.send({ t: "focus" }); focusAddress(); break;
    case "reload": reload(); break;
    case "bookmark": toggleBookmark(); break;
    case "nextTab": cycleTab(1); break;
    case "prevTab": cycleTab(-1); break;
    case "back": goBack(); break;
    case "fwd": goForward(); break;
  }
}
function onHostEvent(raw) {
  let ev = raw;
  try { if (typeof raw === "string") ev = JSON.parse(raw); } catch (_) { return; }
  if (!ev || !ev.t) return;
  switch (ev.t) {
    case "tab": onTab(ev.tab); break;
    case "tab.closed": {
      const tab = state.tabs.find(x => x.wid === ev.id);
      if (tab) closeTab(tab.id);
      break;
    }
    case "page.touch": closeModal(); closePop(); closeTools(); closeMenu(); break;
    case "ask":
      openModal({
        title: ev.title || "Paper",
        body: `<p>${esc(ev.text || "")}</p>`,
        buttons: [{ label: ev.no || "Cancel" },
          { label: ev.yes || "OK", primary: true, act: () => host.send({ t: "ask.reply", id: ev.id, ok: true }) }]
      });
      break;
    case "tab.new": {
      const t = ev.tab;
      const tab = mkTab({ kind: "web", title: t.title, url: t.url, host: t.host, k: t.k, loading: t.loading,
                          progress: t.progress, canBack: t.canBack, canFwd: t.canFwd, fav: t.fav }, t.id);
      state.activeId = tab.id;
      state.tool = null;
      closeOverlays();
      renderAll();
      break;
    }
    case "progress": if (ev.id === activeWid()) mo.setProgress($("#loadbar"), ev.value, ev.done); break;
    case "suggest":
      if (aState.open && $("#addr") && $("#addr").value.trim() === ev.q) {
        SUGGEST = ev.items || [];
        aState.items = editItems(ev.q);
        paintDrop($("#addr-drop"), aState);
      }
      break;
    case "history": HISTORY = ev.items || []; if (cur().kind === "list" && cur().list === "history") renderContent(); break;
    case "downloads": DOWNLOADS = ev.items || []; if (onDownloads()) renderContent(); break;
    case "tasks": TASKS = ev.tasks || {}; renderToday(); if (state.pop === "calendar") paintCalendar(); break;
    case "alarms": ALARMS = ev.items || []; renderToday(); if (state.pop === "alarms") paintAlarms(); break;
    case "alarm.ring": {
      const a = ev.alarm, i = ALARMS.findIndex(x => x.id === a.id);
      if (i >= 0) ALARMS[i] = a; else ALARMS.push(a);
      ringAlarm(a);
      break;
    }
    case "toast": toast(ev.msg); break;
    case "shortcut": onShortcut(ev.name); break;
    case "open": openInNewTab(ev.url); break;
    case "blocked":
      state.blocked[ev.id] = ev.count;
      if (ev.id === activeWid()) { syncToolbar(); if (state.pop === "site") paintSite(); }
      break;
    case "tool.result": state.tool = null; renderChip(); showToolResult(ev.tool, ev.data || {}); break;
    case "tool.end": state.tool = null; renderChip(); break;
  }
}
window.__hostEvent = onHostEvent;

/* ------------------------------ Start-up ------------------------------ */
$("#btn-back").innerHTML = icon("back");
$("#btn-fwd").innerHTML = icon("fwd");
$("#btn-reload").innerHTML = icon("reload");
$("#btn-tools").innerHTML = icon("tools");
$("#btn-menu").innerHTML = icon("menu");

const startup = get("general.startup");
if (startup === "session" && boot.session && boot.session.tabs && boot.session.tabs.length) {
  restoreSession(boot.session.tabs);
} else {
  mkTab(startup === "blank" ? blank() : home());
  state.activeId = state.tabs[0].id;
}
if (boot.missed && boot.missed.length) {
  if (get("alarms.background")) {
    toast(boot.missed.length === 1 ? `${boot.missed[0].label} rang while Paper was closed.`
      : `${boot.missed.length} alarms rang while Paper was closed.`);
  } else if (get("alarms.missed") === "show") {
    state.banner = boot.missed;
  }
}
applySettings();
renderAll();
new ResizeObserver(() => reportLayout()).observe($("#content"));
window.addEventListener("resize", updateAvoid);
document.documentElement.classList.remove("booting");
host.send({ t: "ui.ready" });

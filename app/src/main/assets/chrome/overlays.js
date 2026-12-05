"use strict";
/* Things that open over the page: the address and search editor's suggestions, the engine menu,
   the calendar, alarms and site information sheets, and the dialogs. */

/* ------------------------------ Suggestions in the editor ------------------------------ */
/* Recent searches are kept on this device. Suggestions from the search engine are only asked for
   when the user turned that on: they send what is typed to the engine. */
let suggestTimer = 0;
function askSuggestions(q) {
  const text = q.trim();
  if (!get("search.suggestions") || !get("search.remoteSuggestions") || text.length < 2) { SUGGEST = []; return; }
  clearTimeout(suggestTimer);
  suggestTimer = setTimeout(() => host.send({ t: "suggest", q: text, engine: engineId() }), 220);
}
function qItems(q) {
  const ql = q.trim().toLowerCase();
  const items = [];
  if (!ql) {
    items.push({ head: "Recent searches" });
    if (RECENT.length) RECENT.forEach(s => items.push({ type: "recent", text: s }));
    else items.push({ type: "empty", text: "No recent searches" });
    return items;
  }
  const rec = RECENT.filter(s => s.toLowerCase().includes(ql)).slice(0, 2);
  const sug = SUGGEST.filter(s => s.toLowerCase().includes(ql) && s.toLowerCase() !== ql).slice(0, 5);
  if (rec.length) { items.push({ head: "Recent searches" }); rec.forEach(s => items.push({ type: "recent", text: s })); }
  if (sug.length) { items.push({ head: "Suggestions" }); sug.forEach(s => items.push({ type: "sug", text: s })); }
  items.push({ type: "search", text: q.trim() });
  return items;
}
function aItems(v) {
  const ql = v.trim().toLowerCase();
  const items = [];
  const site = s => ({ type: "site", text: s.t, url: s.u, full: s.url || "https://" + s.u, k: s.k });
  if (!ql) {
    items.push({ head: "Recent sites" });
    const rec = SITES.slice(0, 6);
    if (rec.length) rec.forEach(s => items.push(site(s)));
    else items.push({ type: "empty", text: "No recent sites" });
    return items;
  }
  if (get("search.fromAddressBar")) items.push({ type: "search", text: v.trim() });
  if ("settings about:settings about:preferences browser://settings".includes(ql)) items.push({ type: "settings", text: "Settings", url: "browser://settings" });
  const hits = SITES.filter(s => (s.t + " " + s.u).toLowerCase().includes(ql)).slice(0, 5);
  if (hits.length) { items.push({ head: "Matches" }); hits.forEach(s => items.push(site(s))); }
  if (!items.length) items.push({ type: "empty", text: "Search from the address bar is off" });
  return items;
}
/* The home page's search box asks for searches; the address pill asks for addresses. */
const editItems = v => state.edit === "search" ? qItems(v) : aItems(v);
function paintDrop(drop, st) {
  if (!st.open) { drop.hidden = true; drop.innerHTML = ""; updateAvoid(); return; }
  const eng = ENGINES[engineId()];
  const rows = st.items.map((it, i) => {
    if (it.head) return `<div class="drop-head">${it.head}</div>`;
    if (it.type === "empty") return `<div class="drop-row muted">${esc(it.text)}</div>`;
    const ic = it.type === "recent" ? icon("clock") : it.type === "sug" ? icon("search")
      : it.type === "search" ? eng.logo : it.type === "settings" ? icon("gear") : letter(it.k || "•");
    const main = it.type === "search"
      ? `Search ${eng.name} for “${esc(it.text)}”`
      : it.url ? `<span class="txt">${esc(it.text)}</span><span class="sub">${esc(it.url)}</span>` : `<span class="txt">${esc(it.text)}</span>`;
    const del = it.type === "recent"
      ? `<button class="drop-del" type="button" data-act="recent-delete" data-i="${i}" aria-label="Delete “${esc(it.text)}”">${icon("x")}</button>`
      : "";
    return `<div class="drop-row" role="option" data-act="a-row" data-i="${i}" aria-selected="${i === st.active}">${ic}${main}${del}</div>`;
  }).join("");
  const canSearch = state.edit === "search" || get("search.fromAddressBar");
  const foot = canSearch
    ? `<div class="drop-foot" data-act="a-foot">${eng.logo}<span>Search with ${eng.name}</span></div>`
    : `<div class="drop-foot"><span>Search from the address bar is off</span></div>`;
  const was = !drop.hidden;
  drop.innerHTML = rows + foot;
  drop.hidden = false;
  if (!was) mo.dropIn(drop, drop.querySelectorAll(".drop-row"));
  updateAvoid();
}
function openA() {
  const a = $("#addr");
  if (!a) return;
  aState.open = true; aState.items = editItems(a.value); aState.active = -1;
  paintDrop($("#addr-drop"), aState);
  askSuggestions(a.value);
}
function closeA() {
  aState.open = false; aState.active = -1;
  const d = $("#addr-drop");
  if (d) paintDrop(d, aState);
}
function move(st, d, drop) {
  const idx = st.items.map((it, i) => it.head || it.type === "empty" ? -1 : i).filter(i => i >= 0);
  if (!idx.length) return;
  let p = idx.indexOf(st.active);
  p = p < 0 ? (d > 0 ? 0 : idx.length - 1) : (p + d + idx.length) % idx.length;
  st.active = idx[p];
  paintDrop(drop, st);
}
function pickA(i) {
  const it = aState.items[i];
  if (!it || it.head || it.type === "empty") return;
  if (it.type === "search" || it.type === "recent" || it.type === "sug") search(it.text);
  else if (it.type === "settings") openSettings();
  else if (it.full) openWeb(it.full);
  else goAddress(it.url);
}
/* Remove one recent search from the list and from storage. */
function deleteRecent(i) {
  const it = aState.items[i];
  if (!it || it.type !== "recent") return;
  RECENT = RECENT.filter(s => s !== it.text);
  host.send({ t: "search.recent", q: it.text, remove: true });
  closeA();
  openA();
}
/* Enter, or the row at the bottom of the list: do what the editor was opened for. */
function submitEdit() {
  const v = $("#addr").value;
  if (state.edit === "search") search(v); else goAddress(v);
}

/* ------------------------------ Engine menu ------------------------------ */
function toggleEngineMenu(btn) {
  const menu = $("#engine-menu");
  if (!menu) return;
  const open = menu.hidden;
  closeA();
  if (!open) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); return; }
  menu.innerHTML = `<div class="menu-title">Search engine</div>` + engineList().map(id => {
    const e = ENGINES[id];
    return `<div class="menu-row" role="menuitemradio" aria-checked="${id === engineId()}" data-act="engine-pick" data-engine="${id}">
      ${e.logo}<span>${e.name}</span>${id === engineId() ? icon("check", "check") : ""}</div>`;
  }).join("");
  menu.hidden = false;
  btn.setAttribute("aria-expanded", "true");
  mo.dropIn(menu, menu.querySelectorAll(".menu-row"));
}
function pickEngine(id) {
  setSetting("search.engine", id);
  if (!engineList().includes(id)) setEngineList(engineList().concat(id));
  applySettings();
  renderEngineBtn();
  const btn = $("#engine-btn");
  if (btn) { btn.setAttribute("aria-expanded", "false"); mo.pop(btn.firstElementChild); }
  const menu = $("#engine-menu");
  if (menu) { mo.dropOut(menu); menu.hidden = true; }
  if (state.edit) openA();
}

/* ------------------------------ Sheets: calendar, alarms, site information ------------------------------ */
const iso = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
function paintCalendar() {
  const { y, m, sel } = state.cal;
  const fd = Number(get("cal.firstDay"));
  const first = (new Date(y, m, 1).getDay() - fd + 7) % 7;
  const dows = DOW.slice(fd).concat(DOW.slice(0, fd));
  const days = new Date(y, m + 1, 0).getDate();
  const prevDays = new Date(y, m, 0).getDate();
  const cells = [];
  for (let i = first - 1; i >= 0; i--) cells.push({ d: prevDays - i, out: true, date: iso(m ? y : y - 1, m ? m - 1 : 11, prevDays - i) });
  for (let d = 1; d <= days; d++) cells.push({ d, out: false, date: iso(y, m, d) });
  for (let d = 1; cells.length < 42; d++) cells.push({ d, out: true, date: iso(m < 11 ? y : y + 1, m < 11 ? m + 1 : 0, d) });
  const grid = dows.map(x => `<div class="cal-dow">${x}</div>`).join("") + cells.map(c =>
    `<button class="cal-day${c.out ? " out" : ""}${c.date === TODAY ? " today" : ""}" type="button" data-act="cal-day" data-date="${c.date}"
       aria-selected="${c.date === sel}">${c.d}${(TASKS[c.date] || []).length ? '<i class="dot"></i>' : ""}</button>`).join("");
  const all = TASKS[sel] || [];
  const tasks = all.filter(t => get("cal.showDone") || !t.done);
  const rem = Number(get("cal.reminder"));
  const sd = new Date(sel + "T00:00:00");
  const label = sd.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const list = tasks.length ? tasks.map(t =>
    `<div class="task${t.done ? " done" : ""}"><button class="box" type="button" data-act="task" data-id="${t.id}" aria-label="Toggle ${esc(t.title)}">${icon("check")}</button>
      <span class="txt">${esc(t.title)}</span>${t.time ? `<span class="time">${fmtTime(t.time)}${rem && !t.done ? ` · ${rem} min before` : ""}</span>` : ""}</div>`).join("")
    : `<div class="empty">${all.length ? "No open tasks for this date." : "No tasks for this date."}</div>`;
  $("#pop-calendar").innerHTML = `
    <div class="sheet-grab"></div>
    <div class="sheet-head">
      <button class="ibtn" type="button" data-act="cal-prev" aria-label="Previous month">${icon("back")}</button>
      <span class="sheet-title center">${MONTHS[m]} ${y}</span>
      <button class="ibtn" type="button" data-act="cal-next" aria-label="Next month">${icon("fwd")}</button>
      <button class="linkbtn" type="button" data-act="cal-today">Today</button>
      <button class="ibtn" type="button" data-act="pop-close" aria-label="Close calendar">${icon("x")}</button>
    </div>
    <div class="sheet-body">
      <div class="cal-grid">${grid}</div>
      <div class="cal-tasks"><div class="cal-date">${label}</div>${list}
        <form class="task-form" id="task-form">
          <input id="task-title" type="text" placeholder="Add a task" aria-label="Task title" maxlength="60" autocomplete="off">
          <input id="task-time" type="time" aria-label="Time (optional)">
          <button class="btn" type="submit">Add</button>
        </form>
      </div>
    </div>`;
}
function paintAlarms() {
  const rows = ALARMS.map(a => `<div class="alarm${a.on ? "" : " off"}">
    <span class="t">${fmtTime(a.time)}</span>
    <span class="l"><b>${esc(a.label)}</b><span>${esc(a.rec || "Once")}</span></span>
    <button class="ibtn" type="button" data-act="alarm-test" data-id="${a.id}" aria-label="Ring ${esc(a.label)}" title="Ring this alarm">${icon("bell")}</button>
    <button class="switch" type="button" role="switch" aria-checked="${a.on}" data-act="alarm-toggle" data-id="${a.id}" aria-label="Toggle ${esc(a.label)}"></button>
  </div>`).join("");
  const form = state.alarmForm ? `<form class="alarm-form" id="alarm-form">
      <input id="alarm-time" type="time" value="10:00" aria-label="Time" required>
      <input id="alarm-label" type="text" placeholder="Label" aria-label="Label" maxlength="40" autocomplete="off">
      <button class="btn" type="submit">Add</button>
      <button class="btn" type="button" data-act="alarm-cancel">Cancel</button>
    </form>` : "";
  $("#pop-alarms").innerHTML = `<div class="sheet-grab"></div>
    <div class="sheet-head"><span class="sheet-title">Alarms</span>
      <button class="linkbtn" type="button" data-act="alarm-new">+ New alarm</button>
      <button class="ibtn" type="button" data-act="pop-close" aria-label="Close alarms">${icon("x")}</button></div>
    <div class="sheet-body">${form}${rows || `<div class="empty">No alarms yet.</div>`}</div>`;
}
let zoomShown = null;
function paintSite() {
  const tab = activeTab(), e = cur();
  const secure = /^https:/i.test(e.url);
  const n = state.blocked[tab.wid] || 0;
  const saved = BOOKMARKS.some(b => b.url === e.url);
  $("#pop-site").innerHTML = `
    <div class="sheet-grab"></div>
    <div class="sheet-head"><span class="sheet-title">${esc(e.host || displayUrl(e.url))}</span>
      <button class="ibtn" type="button" data-act="pop-close" aria-label="Close">${icon("x")}</button></div>
    <div class="sheet-body">
      <dl class="info">
        <div><dt>Connection</dt><dd>${secure ? "Encrypted" : "Not encrypted"}</dd></div>
        <div><dt>Tracking protection</dt><dd>${ETP[get("privacy.etp")] || "Standard"}${n ? ` · ${n} blocked` : ""}</dd></div>
        <div><dt>Do not sell or share</dt><dd>${get("privacy.gpc") ? "On" : "Off"}</dd></div>
        <div><dt>HTTPS-Only Mode</dt><dd>${get("privacy.httpsOnly") ? "On" : "Off"}</dd></div>
        <div><dt>Cookies</dt><dd>${get("privacy.clearOnExit") ? "Deleted when Paper closes" : "Kept until they expire"}</dd></div>
        <div><dt>Zoom</dt><dd class="zoomctl">
          <button class="ibtn" type="button" data-act="zoom-out" aria-label="Zoom out">−</button>
          <span id="zoom-val">${get("a11y.zoom")}%</span>
          <button class="ibtn" type="button" data-act="zoom-in" aria-label="Zoom in">+</button>
          <button class="linkbtn" type="button" data-act="zoom-reset">Reset</button>
        </dd></div>
      </dl>
      <div class="pop-actions">
        <button class="btn" type="button" data-act="bm-toggle">${saved ? "Remove bookmark" : "Bookmark this page"}</button>
        <button class="btn" type="button" data-act="clear-site">Clear cookies and site data</button>
      </div>
    </div>`;
  mo.count($("#zoom-val"), get("a11y.zoom"), "%", zoomShown);
  zoomShown = get("a11y.zoom");
}
function stepZoom(d) {
  const z = Number(get("a11y.zoom"));
  const i = Math.max(0, Math.min(ZOOMS.length - 1, (ZOOMS.indexOf(z) < 0 ? ZOOMS.indexOf(100) : ZOOMS.indexOf(z)) + d));
  setSetting("a11y.zoom", ZOOMS[i]);
  applySettings();
}

/* ------------------------------ Alarms, calendar, downloads ------------------------------ */
function ringAlarm(a) {
  if (!a) return;
  closePop();
  const sound = get("alarms.sound") === "default";
  openModal({
    title: "Alarm",
    body: `<div class="ring${sound ? "" : " silent"}">${icon("ring")}<div>
      <div class="ring-time">${fmtTime(a.time)}</div><div class="ring-label">${esc(a.label)}</div>
      <div class="ring-sound">${sound ? "Sound: Default" : "Sound: None"}</div></div></div>`,
    buttons: [
      { label: `Snooze ${get("alarms.snooze")} min`, act: () => {
        host.send({ t: "alarm.snooze", id: a.id });
        toast(`Snoozed for ${get("alarms.snooze")} minutes. ${a.label} will ring again.`);
      } },
      { label: "Dismiss", primary: true, act: () => host.send({ t: "alarm.dismiss", id: a.id }) }
    ]
  });
}
function deleteCompleted() {
  const r = host.send({ t: "task.clearDone" });
  const n = r.removed || 0;
  toast(n ? `${n} completed ${n === 1 ? "task" : "tasks"} deleted` : "No completed tasks");
}
const onDownloads = () => cur().kind === "list" && cur().list === "downloads";
function downloadAction(kind, id) {
  if (kind === "remove" || kind === "cancel") mo.ghostOut($("#dl-" + id));
  host.send({ t: "download." + kind, id });
}

/* ------------------------------ Local data, search engines, updates ------------------------------ */
function clearBrowsingData() {
  openModal({
    title: "Clear browsing data",
    body: `<p>This removes history, the recent sites shown in the address bar and recent searches. Bookmarks and downloads are kept.</p>`,
    buttons: [{ label: "Cancel" }, { label: "Clear", primary: true, act: () => {
      host.send({ t: "history.clear" });
      HISTORY = []; SITES = []; RECENT = [];
      renderContent();
      toast("Browsing data cleared");
    } }]
  });
}
function exportCalendar() {
  const r = host.send({ t: "data.ics" });
  const ics = r.ics || "";
  openModal({
    title: "Export calendar",
    wide: true,
    body: `<p>Calendar and tasks as a calendar file.</p>
      <textarea class="ics" id="ics" rows="10" readonly aria-label="Calendar file">${esc(ics)}</textarea>`,
    buttons: [
      { label: "Close" },
      { label: "Save…", act: () => host.send({ t: "data.saveIcs", ics }) },
      { label: "Copy", primary: true, keep: true, act: copyICS }
    ]
  });
}
function copyText(text) {
  const r = host.send({ t: "clipboard", text });
  toast(r.ok ? "Copied to clipboard" : "Could not copy");
}
function copyICS() { const ta = $("#ics"); if (ta) copyText(ta.value, ta); }
function manageEngines() {
  const on = engineList();
  const rows = Object.values(ENGINES).map(e => {
    const isDef = e.id === engineId();
    return `<div class="eng-row">${e.logo}<span>${e.name}</span>
      <button class="switch" type="button" role="switch" aria-checked="${on.includes(e.id)}" data-act="eng-toggle" data-engine="${e.id}"
        aria-label="Show ${e.name} in the search box menu" ${isDef ? "disabled" : ""}></button>
      ${isDef ? `<span class="set-val">Default</span>` : `<button class="btn" type="button" data-act="eng-default" data-engine="${e.id}">Make default</button>`}</div>`;
  }).join("");
  openModal({
    title: "Search engines",
    body: `<p>Choose which engines appear in the search box menu and which one is the default.</p><div class="eng-list">${rows}</div>`,
    buttons: [{ label: "Done", primary: true }]
  });
}
function checkUpdates() {
  openModal({
    title: "Updates",
    body: `<p>Paper ${esc(state.version)}. This copy does not check for updates or install them.</p>`,
    buttons: [{ label: "OK", primary: true }]
  });
}

/* ------------------------------ Tools ------------------------------ */
/* A tool is started from the tools sheet, which closes so the page can be touched. */
function runTool(id) {
  if (cur().kind !== "web") return;
  state.tool = id;
  host.send({ t: "tool.run", tool: id });
  closeTools();
  renderChip();
}
function cancelTool() {
  if (!state.tool) return;
  const tab = activeTab();
  host.send({ t: "tool.cancel", id: tab.wid });
  state.tool = null;
  renderChip();
}
/* What a page reports is shown as text, never as markup or as a style it chose. */
const hexColor = v => /^#[0-9a-f]{3,8}$/i.test(String(v || "")) ? v : "transparent";
const imageUrl = v => /^(https?:\/\/|data:image\/)/i.test(String(v || ""));
const kv = rows => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
function showToolResult(tool, data) {
  if (tool === "shot") {
    openModal({
      title: "Full Page Screenshot",
      body: `<p>Saved as <b>${esc(data.name || "screenshot.png")}</b> in ${esc(data.where || "Pictures")}.</p>
        ${kv([["Size", `${data.w || 0} × ${data.h || 0} pixels`]])}`,
      buttons: [{ label: "Close", primary: true }]
    });
  } else if (tool === "text") {
    openModal({
      title: "Text Extractor", wide: true,
      body: `<p class="hint">${esc(data.title || "")} · ${data.words || 0} words</p><pre class="tool-out" id="tool-text">${esc(data.text || "")}</pre>`,
      buttons: [
        { label: "Close" },
        { label: "Save as Markdown", act: () => host.send({ t: "data.saveText", name: (data.title || "page") + ".md", text: data.text || "" }) },
        { label: "Copy", primary: true, keep: true, act: () => { const p = $("#tool-text"); if (p) copyText(p.textContent, null); } }
      ]
    });
  } else if (tool === "color") {
    openModal({
      title: "Color Picker",
      body: `<p><span class="swatch" style="background:${hexColor(data.hex)}"></span>${esc(data.tag || "")}${data.prop ? ` · ${esc(data.prop)}` : ""}</p>
        ${kv([["HEX", data.hex], ["RGB", data.rgb], ["HSL", data.hsl]])}`,
      buttons: [{ label: "Close" }, { label: "Copy HEX", primary: true, keep: true, act: () => copyText(data.hex, null) }]
    });
  } else if (tool === "font") {
    openModal({
      title: "Font Inspector",
      body: kv([["Element", data.tag], ["Declared", data.declared], ["Rendered", data.rendered], ["Size", data.size],
                ["Weight", data.weight], ["Line height", data.lineHeight], ["Letter spacing", data.letterSpacing], ["Color", data.color]]),
      buttons: [{ label: "Close", primary: true }]
    });
  } else if (tool === "element") {
    openModal({
      title: "Element Inspector", wide: true,
      body: `${kv([["Element", data.tag], ["Size", data.size], ["Position", data.position]])}
        <p class="hint" style="margin-top:12px">HTML</p><pre class="tool-out">${esc(data.html || "")}</pre>
        <p class="hint" style="margin-top:12px">Computed CSS</p><pre class="tool-out">${esc(data.css || "")}</pre>`,
      buttons: [{ label: "Close" }, { label: "Copy HTML", keep: true, act: () => copyText(data.html || "", null) }]
    });
  } else if (tool === "asset") {
    const list = (data.assets || []).map(a => `<div class="asset-row">${imageUrl(a.url) ? `<img src="${esc(a.url)}" alt="" loading="lazy">` : ""}
      <div class="txt"><b>${esc(a.name)}</b><span>${esc(a.type)}${a.size ? " · " + esc(a.size) : ""}</span></div>
      <button class="btn" type="button" data-act="asset-save" data-url="${esc(a.url)}" data-name="${esc(a.name)}">Save</button></div>`).join("");
    openModal({
      title: "Asset Extractor", wide: true,
      body: (data.assets || []).length ? `<div class="asset-list">${list}</div>` : `<div class="empty">This page uses no images.</div>`,
      buttons: [{ label: "Close", primary: true }]
    });
  }
}

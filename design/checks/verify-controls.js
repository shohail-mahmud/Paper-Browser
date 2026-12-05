const { chromium } = require(process.env.PW);
const out = require("path").join(__dirname, "out") + require("path").sep;
require("fs").mkdirSync(out, { recursive: true });
let fails = 0;
const check = (name, ok, detail = "") => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  [" + detail + "]" : "")); };
(async () => {
  const browser = await chromium.launch();
  const url = require("url").pathToFileURL(require("path").join(__dirname, "..", "mockup", "index.html")).href;
  const errors = [];
  /* REDUCED=1 runs the same checks with the system's "reduce motion" setting on. */
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: process.env.REDUCED === "1" ? "reduce" : "no-preference" });
  page.setDefaultTimeout(6000);
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
  /* Motion runs by default. Measurements and counts wait for it to settle first. */
  const settle = () => page.evaluate(() => window.__mo.settle());
  const load = async () => { await page.goto(url); await page.waitForTimeout(120); await settle(); };
  const openSettings = async () => {
    if (await page.isVisible(".action[data-id='settings']")) { await page.click(".action[data-id='settings']"); }
    else { await page.click("#addr"); await page.fill("#addr", "settings"); await page.keyboard.press("Enter"); }
    await page.waitForTimeout(60);
  };
  const cat = async id => { await page.click(".set-cat[data-pane='" + id + "']"); await page.waitForTimeout(40); };
  const h = async sel => { await settle(); return page.evaluate(s => Math.round(document.querySelector(s).getBoundingClientRect().height), sel); };
  const w = async sel => { await settle(); return page.evaluate(s => Math.round(document.querySelector(s).getBoundingClientRect().width), sel); };
  const x = async sel => { await settle(); return page.evaluate(s => Math.round(document.querySelector(s).getBoundingClientRect().x), sel); };
  const text = async sel => { await settle(); return page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, sel); };
  const count = async sel => { await settle(); return page.locator(sel).count(); };
  const shot = async name => { await settle(); await page.screenshot({ path: out + name }); };

  // ---------- A. baseline ----------
  await load();
  check("layout: tabs full width, sidebar below", await page.evaluate(() => { const t = document.querySelector("#tabs").getBoundingClientRect(), s = document.querySelector("#sidebar").getBoundingClientRect(); return t.width === 1280 && t.y === 0 && s.y === 38 && s.x === 0; }));
  await shot("50-home.png");
  const side = await page.locator("#sidebar .nav-item .label").allTextContents();
  check("Settings is pinned in the side panel", side.includes("Settings") && side.indexOf("Settings") === 7 && !side.includes("About Browser"), side.join(", "));
  await page.click(".nav-item.more"); await page.waitForTimeout(60);
  const side2 = await page.locator("#sidebar .nav-item .label").allTextContents();
  check("See more holds only About Browser", side2.includes("About Browser") && side2.indexOf("About Browser") === side2.length - 1 && side2.includes("Settings"), side2.join(", "));
  await page.click(".nav-item.more"); await page.waitForTimeout(60);
  await page.click("[data-nav='settings']"); await page.waitForTimeout(60);
  check("Settings opens from the side panel", await count(".settings") === 1);
  await page.click("#btn-back"); await page.waitForTimeout(40);

  // popovers open beside the control that opened them, and only that control looks open
  const popState = () => page.evaluate(() => {
    const r = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, right: b.right, bottom: b.bottom }; };
    const q = s => document.querySelector(s);
    const cal = q("#pop-calendar"), alm = q("#pop-alarms");
    return {
      cal: cal.hidden ? null : r(cal), alm: alm.hidden ? null : r(alm), app: r(q("#app")), side: r(q("#sidebar")),
      btn: r(q("#btn-calendar")), nav: r(q(".nav-item[data-nav='calendar']")), navA: r(q(".nav-item[data-nav='alarms']")),
      exp: { btn: q("#btn-calendar").getAttribute("aria-expanded"), nav: q(".nav-item[data-nav='calendar']").getAttribute("aria-expanded"), today: [...document.querySelectorAll(".today-item[data-pop='calendar']")].map(b => b.getAttribute("aria-expanded")) }
    };
  });
  await page.click("#btn-calendar"); await page.waitForTimeout(40);
  let ps = await popState();
  check("toolbar button opens its popover under the button", ps.cal && Math.abs(ps.cal.right - ps.btn.right) <= 1 && ps.cal.y - ps.btn.bottom > 0 && ps.cal.y - ps.btn.bottom < 12 && ps.exp.btn === "true" && ps.exp.nav === "false" && ps.exp.today.every(v => v === "false"), JSON.stringify({ pop: ps.cal, btn: ps.btn, exp: ps.exp }));
  await page.keyboard.press("Escape"); await page.waitForTimeout(40);
  await page.click(".nav-item[data-nav='calendar']"); await page.waitForTimeout(40);
  ps = await popState();
  check("sidebar item opens its popover beside the sidebar", ps.cal && Math.round(ps.cal.x - ps.side.right) === 8 && ps.cal.y >= 8 && ps.cal.bottom <= ps.app.bottom && ps.exp.nav === "true" && ps.exp.btn === "false" && ps.exp.today.every(v => v === "false"), JSON.stringify({ pop: ps.cal, side: ps.side, app: ps.app, exp: ps.exp }));
  await page.keyboard.press("Escape"); await page.waitForTimeout(40);
  check("closing the popover resets every control", await page.evaluate(() => [...document.querySelectorAll("[data-pop='calendar']")].every(b => b.getAttribute("aria-expanded") === "false") && document.querySelector(".nav-item[data-nav='calendar']").getAttribute("aria-expanded") === "false"));
  await page.click("#collapse"); await page.waitForTimeout(250);
  await page.click(".nav-item[data-nav='alarms']"); await page.waitForTimeout(40);
  ps = await popState();
  check("collapsed sidebar item opens its popover beside the sidebar", ps.alm && Math.round(ps.alm.x - ps.side.right) === 8 && Math.abs(ps.alm.y - ps.navA.y) <= 1 && ps.alm.bottom <= ps.app.bottom, JSON.stringify({ pop: ps.alm, side: ps.side, nav: ps.navA }));
  // clicking the control that opened a popover switches it off; a double click ends off
  await page.keyboard.press("Escape"); await page.waitForTimeout(40);
  await page.click(".nav-item[data-nav='alarms']"); await page.waitForTimeout(40);
  const onA = await popState();
  await page.click(".nav-item[data-nav='alarms']"); await page.waitForTimeout(40);
  const offA = await popState();
  check("clicking the same sidebar item again switches its popover off", !!onA.alm && !offA.alm && await page.evaluate(() => document.querySelector(".nav-item[data-nav='alarms']").getAttribute("aria-expanded") === "false"), JSON.stringify({ open: !!onA.alm, after: !!offA.alm }));
  await page.click(".nav-item[data-nav='alarms']"); await page.waitForTimeout(40);
  const onB = await popState();
  await page.dblclick(".nav-item[data-nav='alarms']"); await page.waitForTimeout(40);
  const offB = await popState();
  check("double-clicking an open sidebar item switches it off", !!onB.alm && !offB.alm, JSON.stringify({ open: !!onB.alm, after: !!offB.alm }));
  await page.click("#btn-calendar"); await page.waitForTimeout(40);
  const onC = await popState();
  await page.dblclick("#btn-calendar"); await page.waitForTimeout(40);
  const offC = await popState();
  check("double-clicking an open toolbar button switches it off", !!onC.cal && !offC.cal, JSON.stringify({ open: !!onC.cal, after: !!offC.cal }));
  await page.click(".nav-item[data-nav='alarms']"); await page.waitForTimeout(40);
  await page.mouse.click(900, 700); await page.waitForTimeout(40);
  check("clicking away from a popover still closes it", !(await popState()).alm);
  await page.keyboard.press("Escape"); await page.click("#collapse"); await page.waitForTimeout(250);
  await page.click("#btn-downloads"); await page.waitForTimeout(60);
  check("sample download completes after load", await page.waitForFunction(() => { const e = document.querySelector("#dl-d2 .u"); return e && e.textContent.includes("Completed"); }, null, { timeout: 5000 }).then(() => true, () => false));
  await page.click("#btn-back"); await page.waitForTimeout(40);

  // audit: every button is wired
  const dead = await page.evaluate(() => Array.from(document.querySelectorAll("button")).filter(b => !b.dataset.act && b.type !== "submit").map(b => b.outerHTML.slice(0, 80)));
  check("audit: no unwired buttons on home", dead.length === 0, dead.join(" | "));

  // ---------- B. compact density ----------
  const rowH0 = await h(".action");
  await openSettings(); await cat("appearance");
  const tabH0 = await h(".tab");
  await page.selectOption(".set-select[data-key='appearance.density']", "compact");
  await page.waitForTimeout(60);
  const tabH1 = await h(".tab");
  await page.click("#btn-back"); await page.waitForTimeout(60);
  const rowH1 = await h(".action");
  check("compact density changes layout", tabH0 === 32 && tabH1 === 27 && rowH0 === 45 && rowH1 === 38, `tab ${tabH0}->${tabH1}, row ${rowH0}->${rowH1}`);
  await shot("51-compact.png");
  await openSettings(); await cat("appearance");
  await page.selectOption(".set-select[data-key='appearance.density']", "normal");

  // window controls toggle
  await page.click(".switch[data-key='appearance.windowControls']");
  check("window controls can be hidden", await count(".wincontrols") === 0);
  await page.keyboard.press("Control+Shift+W");
  check("Ctrl+Shift+W closes the window", await page.isVisible("#closed"));
  await page.click("[data-act='win-open']"); await page.waitForTimeout(60);
  check("reopen shows home", await count(".title") === 1 && await count(".wincontrols") === 0);
  await openSettings(); await cat("appearance");
  await page.click(".switch[data-key='appearance.windowControls']");
  check("window controls come back", await count(".wincontrols") === 1);

  // ---------- C. window states ----------
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("[data-act='win-max']"); await page.waitForTimeout(60);
  const appW = await w("#app");
  check("restore shrinks the window", appW < 1280 && appW > 900, "width " + appW);
  await shot("52-windowed.png");
  await page.click("[data-act='win-min']"); await page.waitForTimeout(40);
  check("minimize shows the restore bar", await page.isVisible("#minbar") && !(await page.isVisible("#app")));
  await page.click("[data-act='win-restore']"); await page.waitForTimeout(40);
  check("restore returns to the windowed size", (await w("#app")) === appW);
  await page.click("[data-act='win-max']"); await page.waitForTimeout(40);
  check("maximize fills the viewport", (await w("#app")) === 1280);

  // ---------- D. startup ----------
  await page.click(".tab-new"); await page.click(".tab-new"); await page.waitForTimeout(40);
  await page.locator(".tab").nth(1).click(); await page.waitForTimeout(40);
  await page.click("#addr"); await page.fill("#addr", "settings"); await page.keyboard.press("Enter"); await page.waitForTimeout(60);
  await cat("general");
  await page.selectOption(".set-select[data-key='general.startup']", "session");
  await page.click("[data-act='win-close']"); await page.click("[data-act='win-open']"); await page.waitForTimeout(60);
  check("startup: previous windows and tabs", await count(".tab") === 3 && await count(".settings") === 1, (await count(".tab")) + " tabs");
  await cat("general");
  await page.selectOption(".set-select[data-key='general.startup']", "blank");
  await page.click("[data-act='win-close']"); await page.click("[data-act='win-open']"); await page.waitForTimeout(60);
  check("startup: blank page", await count(".tab") === 1 && await count(".blank") === 1);
  await page.click("#addr"); await page.fill("#addr", "settings"); await page.keyboard.press("Enter"); await page.waitForTimeout(60);
  await cat("general");
  await page.selectOption(".set-select[data-key='general.startup']", "home");
  await page.click("[data-act='win-close']"); await page.click("[data-act='win-open']"); await page.waitForTimeout(60);

  // missed alarms banner on reopen (default: show)
  check("missed alarms banner on reopen", await page.isVisible("#banner") && (await text("#banner .msg")).includes("Wake-up alarm"));
  await shot("53-missed-banner.png");
  await page.click("[data-act='banner-alarms']");
  check("banner opens the alarms popover", await page.isVisible("#pop-alarms") && !(await page.isVisible("#banner")));
  await page.keyboard.press("Escape");
  await openSettings(); await cat("alarms");
  await page.click(".switch[data-key='alarms.background']");
  await page.click("[data-act='win-close']"); await page.click("[data-act='win-open']"); await page.waitForTimeout(60);
  check("background alarms: toast, no banner", !(await page.isVisible("#banner")) && (await count(".toast")) >= 1, await text(".toast"));
  await openSettings(); await cat("alarms");
  await page.click(".switch[data-key='alarms.background']");
  await page.selectOption(".set-select[data-key='alarms.missed']", "discard");
  await page.waitForFunction(() => document.querySelectorAll(".toast").length === 0, null, { timeout: 6000 });
  await page.click("[data-act='win-close']"); await page.click("[data-act='win-open']"); await page.waitForTimeout(60);
  check("missed alarms: discard shows nothing", !(await page.isVisible("#banner")) && (await count(".toast")) === 0);
  await openSettings(); await cat("alarms");
  await page.selectOption(".set-select[data-key='alarms.missed']", "show");

  // ---------- E. new tabs ----------
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await openSettings(); await cat("home");
  await page.selectOption(".set-select[data-key='home.newTab']", "blank");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click(".tab-new"); await page.waitForTimeout(40);
  check("new tabs open a blank page", await count(".blank") === 1);
  await page.keyboard.press("Control+w"); await page.waitForTimeout(40);
  check("Ctrl+W closes the blank tab", await count(".blank") === 0);
  await page.locator(".tab").nth(0).click(); await page.waitForTimeout(40);
  await openSettings(); await cat("home");
  await page.selectOption(".set-select[data-key='home.newTab']", "home");
  await page.click("#btn-back"); await page.waitForTimeout(40);

  // ---------- F/G. positions ----------
  await load();
  await openSettings(); await cat("sidebar");
  await page.selectOption(".set-select[data-key='sidebar.position']", "right");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  check("sidebar moves to the right", (await x("#sidebar")) > (await x(".frame")));
  await page.click(".tab[data-id='2']"); await page.click("#btn-tools"); await page.waitForTimeout(40);
  await shot("54-sidebar-right.png");
  await openSettings(); await cat("tools");
  await page.selectOption(".set-select[data-key='tools.position']", "left");
  await page.waitForTimeout(40);
  check("tools panel moves to the left", (await x("#tools-panel")) < (await x("#content")));
  await shot("55-tools-left.png");
  await page.selectOption(".set-select[data-key='tools.position']", "right");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#btn-tools");
  await openSettings(); await cat("sidebar");
  await page.selectOption(".set-select[data-key='sidebar.position']", "left");
  await page.click("#btn-back"); await page.waitForTimeout(40);

  // ---------- H. calendar ----------
  await load();
  const todayBefore = await count(".today-item");
  await openSettings(); await cat("calendar");
  await page.click(".switch[data-key='cal.showDone']");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  check("hide completed tasks changes the sidebar list", (await count(".today-item")) === todayBefore - 1, `${todayBefore} -> ${await count(".today-item")}`);
  await page.click("#btn-calendar"); await page.waitForTimeout(40);
  check("calendar shows the reminder", (await text(".task .time")).includes("10 min before"));
  await shot("56-calendar.png");
  await page.fill("#task-title", "Buy milk"); await page.fill("#task-time", "18:30");
  await page.click("#task-form button[type='submit']"); await page.waitForTimeout(40);
  check("add task", (await page.locator(".task .txt").allTextContents()).includes("Buy milk"));
  await page.keyboard.press("Escape");
  await openSettings(); await cat("calendar");
  await page.click("[data-act='cal-clear-done']"); await page.waitForTimeout(40);
  check("delete completed tasks", (await text(".toast:last-child")).includes("deleted"), await text(".toast:last-child"));
  await page.selectOption(".set-select[data-key='cal.reminder']", "0");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#btn-calendar"); await page.waitForTimeout(40);
  check("reminder None removes the label", !(await text(".task .time")).includes("before"));
  await page.keyboard.press("Escape");

  // ---------- I. alarms ----------
  await openSettings(); await cat("alarms");
  await page.selectOption(".set-select[data-key='alarms.snooze']", "15");
  await page.selectOption(".set-select[data-key='alarms.sound']", "none");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#btn-alarms"); await page.click("[data-act='alarm-test'][data-id='a1']"); await page.waitForTimeout(60);
  check("ring dialog shows the snooze setting and no sound", (await text(".modal .btn")).includes("Snooze 15 min") && (await text(".ring-sound")) === "Sound: None");
  await shot("57-ring.png");
  await page.click(".modal .btn"); await page.waitForTimeout(60);
  check("snooze confirms in a toast", (await text(".toast:last-child")).includes("07:45"), await text(".toast:last-child"));
  await page.click("#btn-alarms"); await page.waitForTimeout(60);
  check("snooze moves the alarm by 15 minutes", (await page.locator(".alarm .t").first().textContent()) === "07:45", await page.locator(".alarm .t").first().textContent());
  await page.click("[data-act='alarm-new']"); await page.waitForTimeout(40);
  await page.fill("#alarm-time", "11:20"); await page.fill("#alarm-label", "Lunch");
  await page.click("#alarm-form button[type='submit']"); await page.waitForTimeout(40);
  check("new alarm is added", (await page.locator(".alarm .l b").allTextContents()).includes("Lunch"));
  await page.keyboard.press("Escape");
  await openSettings(); await cat("alarms");
  await page.selectOption(".set-select[data-key='alarms.snooze']", "10");
  await page.selectOption(".set-select[data-key='alarms.sound']", "default");
  await page.click("#btn-back"); await page.waitForTimeout(40);

  // ---------- J. search ----------
  await openSettings(); await cat("search");
  await page.click(".switch[data-key='search.fromAddressBar']");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#addr"); await page.fill("#addr", "hello world"); await page.keyboard.press("Enter"); await page.waitForTimeout(60);
  check("address bar search off shows a notice page", await count(".pagecard .msg") === 1, await text(".pagecard .msg"));
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await openSettings(); await cat("search");
  await page.click(".switch[data-key='search.fromAddressBar']");
  await page.click("[data-act='eng-manage']"); await page.waitForTimeout(40);
  await page.click(".switch[data-engine='bing']"); await page.click("[data-act='eng-default'][data-engine='google']"); await page.waitForTimeout(40);
  await page.click(".modal .btn.primary"); await page.waitForTimeout(40);
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#engine-btn"); await page.waitForTimeout(40);
  const menu = await page.locator("#engine-menu .menu-row").allTextContents();
  check("manage engines changes the menu and the default", menu.length === 3 && !menu.some(t => t.includes("Bing")) && (await text("#engine-btn")).includes("Google"), menu.join(" | ") + " / " + (await text("#engine-btn")));
  await shot("58-engine-menu.png");
  await page.keyboard.press("Escape");
  await openSettings(); await cat("search");
  await page.click(".switch[data-key='search.suggestions']");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#q"); await page.fill("#q", "gecko"); await page.waitForTimeout(40);
  check("suggestions off: no dropdown", !(await page.isVisible("#q-drop")));
  await page.keyboard.press("Escape");
  await openSettings(); await cat("search");
  await page.click(".switch[data-key='search.suggestions']");
  await page.selectOption(".set-select[data-key='search.engine']", "ddg");
  await page.click("#btn-back"); await page.waitForTimeout(40);

  // ---------- K. privacy + zoom ----------
  await load();
  await page.click(".tab[data-id='3']"); await page.waitForTimeout(40);
  await page.click("#omni-lead"); await page.waitForTimeout(40);
  check("site information opens", await page.isVisible("#pop-site") && (await text("#pop-site .info")) .includes("Standard"));
  const tw0 = await w(".pagecard h2");
  await page.click("[data-act='zoom-in']"); await page.waitForTimeout(40);
  check("zoom in scales the page", (await w(".pagecard h2")) > tw0 && (await text(".zoomctl span")) === "110%", `${tw0} -> ${await w(".pagecard h2")}`);
  await shot("59-site-info.png");
  await page.click("[data-act='zoom-reset']"); await page.keyboard.press("Escape");
  await openSettings(); await cat("privacy");
  await page.selectOption(".set-select[data-key='privacy.etp']", "strict");
  await page.click(".switch[data-key='privacy.gpc']");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  check("strict protection fills the shield", await page.evaluate(() => document.querySelector("#omni-shield").classList.contains("strict")));
  await page.click("#omni-shield"); await page.waitForTimeout(40);
  check("site information reflects the settings", (await text("#pop-site .info")).includes("Strict") && (await text("#pop-site .info")).includes("Off"));
  await page.click("[data-act='clear-site']"); await page.waitForTimeout(40);
  check("clear site data gives feedback", (await text(".toast:last-child")).includes("cleared"));
  await openSettings(); await cat("privacy");
  await page.selectOption(".set-select[data-key='privacy.etp']", "standard");
  await page.click(".switch[data-key='privacy.gpc']");
  await page.click("#btn-back"); await page.waitForTimeout(40);

  // ---------- L. downloads ----------
  await load();
  await page.click("#btn-downloads"); await page.waitForTimeout(60);
  const firstU = () => page.locator(".lrow .u").first().textContent();
  const firstB = () => page.locator(".lrow b").first().textContent();
  const n0 = await count(".lrow");
  await page.click("[data-act='dl-sim']"); await page.waitForTimeout(60);
  check("simulated download starts", (await count(".lrow")) === n0 + 1 && (await firstU()).includes("Downloads folder"), await firstU());
  await page.waitForFunction(() => document.querySelector(".lrow .u").textContent.includes("Completed"), null, { timeout: 5000 });
  check("simulated download completes", true);
  await page.locator(".lrow [data-act='dl-remove']").first().click(); await page.waitForTimeout(40);
  check("download can be removed", (await count(".lrow")) === n0);
  await page.locator("[data-act='dl-retry']").first().click(); await page.waitForTimeout(300);
  check("failed download can be retried", (await count(".lrow.failed")) === 0, "failed rows left: " + (await count(".lrow.failed")));
  await openSettings(); await cat("downloads");
  await page.selectOption(".set-select[data-key='downloads.folder']", "Desktop");
  await page.click(".switch[data-key='downloads.ask']");
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("[data-act='dl-sim']"); await page.waitForTimeout(60);
  check("ask where to save opens Save as", await page.isVisible(".modal") && (await text(".modal-title")) === "Save as");
  await shot("60-save-as.png");
  await page.fill("#save-name", "notes.txt"); await page.selectOption("#save-folder", "Documents");
  await page.keyboard.press("Enter"); await page.waitForTimeout(80);
  check("Save as starts the download in the chosen folder", (await firstB()) === "notes.txt" && (await firstU()).includes("Documents"), await firstB() + " / " + await firstU());
  await page.locator(".lrow [data-act='dl-cancel']").first().click(); await page.waitForTimeout(40);
  check("download can be cancelled", (await firstU()).includes("Cancelled"), await firstU());
  await openSettings(); await cat("downloads");
  await page.selectOption(".set-select[data-key='downloads.folder']", "Downloads folder");
  await page.click(".switch[data-key='downloads.ask']");
  await page.click("#btn-back"); await page.waitForTimeout(40);

  // ---------- M. local data ----------
  await load();
  await openSettings(); await cat("data");
  await page.click("[data-act='data-export']"); await page.waitForTimeout(40);
  check("export shows the calendar file", (await page.inputValue("#ics")).startsWith("BEGIN:VCALENDAR"));
  await shot("61-export.png");
  await page.keyboard.press("Escape");
  await page.click("[data-act='data-clear']"); await page.waitForTimeout(40);
  await page.click(".modal .btn.primary"); await page.waitForTimeout(60);
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#addr"); await page.keyboard.press("Control+a"); await page.keyboard.press("Backspace"); await page.waitForTimeout(60);
  check("clear browsing data empties the address bar", (await text("#addr-drop .muted")) === "No recent sites");
  await page.keyboard.press("Escape");
  await page.click("#btn-bookmarks"); await page.waitForTimeout(40);
  await page.click(".lrow.click"); await page.waitForTimeout(60);
  check("list rows open the site", await count(".pagecard") === 1, await text(".pagecard h2"));
  await openSettings(); await cat("data");
  await page.click(".switch[data-key='data.usage']"); await page.waitForTimeout(40);
  check("diagnostics status updates", (await text("#diag-status")) === "Usage data is sent to Mozilla.");
  await page.click(".switch[data-key='data.usage']");

  // ---------- N. updates ----------
  await load();
  await openSettings(); await cat("general");
  await page.click("[data-act='update-check']"); await page.waitForTimeout(40);
  check("check for updates finds 0.2", (await text(".modal-title")) === "Update available");
  await page.click(".modal .btn.primary"); await page.waitForTimeout(1400);
  check("update installs and offers restart", (await text(".modal .btn.primary")) === "Restart now");
  await shot("62-update.png");
  await page.click(".modal .btn.primary"); await page.waitForTimeout(120);
  check("restart applies the update", (await text(".toast:last-child")).includes("0.2"), await text(".toast:last-child"));
  await page.click(".action[data-id='settings']"); await cat("about");
  check("About shows the new version", (await text("#about-version")) === "0.2 (mockup)", await text("#about-version"));
  await cat("general");
  await page.click("[data-act='update-check']"); await page.waitForTimeout(40);
  check("second check is up to date", (await text(".modal-title")) === "Up to date");
  await page.keyboard.press("Escape");

  // ---------- O. Ctrl+Tab ----------
  await load();
  await page.click(".tab[data-id='2']"); await page.waitForTimeout(40);
  await page.keyboard.press("Control+Tab"); await page.waitForTimeout(40);
  const t1 = await page.evaluate(() => document.querySelector(".tab[aria-selected='true']").dataset.id);
  await openSettings(); await cat("general");
  await page.click(".switch[data-key='general.mru']");
  await page.click(".tab[data-id='2']"); await page.keyboard.press("Control+Tab"); await page.waitForTimeout(40);
  const t2 = await page.evaluate(() => document.querySelector(".tab[aria-selected='true']").dataset.id);
  check("Ctrl+Tab: recent order vs strip order", t1 === "1" && t2 === "3", `mru -> ${t1}, strip -> ${t2}`);

  // ---------- P. accessibility ----------
  await openSettings(); await cat("accessibility");
  await page.click(".switch[data-key='a11y.focus']");
  await page.click(".switch[data-key='a11y.reduceMotion']");
  check("focus and motion classes apply", await page.evaluate(() => document.querySelector("#app").classList.contains("focus-always") && document.querySelector("#app").classList.contains("reduce-motion")));
  await page.click(".switch[data-key='a11y.focus']");
  await page.click(".switch[data-key='a11y.reduceMotion']");

  // ---------- Q. misc chrome ----------
  await load();
  await page.click(".tab[data-id='2']"); await page.waitForTimeout(40);
  await page.fill("#serp-q", "sqlite wal"); await page.keyboard.press("Enter"); await page.waitForTimeout(60);
  check("results page search box searches again", (await text(".serp-meta")).includes("sqlite wal"));
  await page.click("#btn-reload"); await page.waitForTimeout(40);
  check("reload keeps the page", (await text(".serp-meta")).includes("sqlite wal"));
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#btn-fwd"); await page.waitForTimeout(40);
  check("back and forward", (await text(".serp-meta")).includes("sqlite wal"));
  await page.click(".tab[data-id='1']"); await page.waitForTimeout(40);
  await page.click("#q"); await page.fill("#q", "gecko"); await page.waitForTimeout(60);
  await page.click("#q-drop .drop-foot"); await page.waitForTimeout(60);
  check("suggestion footer searches", (await text(".serp-meta")).includes("gecko"));
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#addr"); await page.fill("#addr", "sqlite wal"); await page.waitForTimeout(60);
  await page.click("#addr-drop .drop-foot"); await page.waitForTimeout(60);
  check("address footer searches", await count(".serp") === 1 && (await text(".serp-meta")).includes("sqlite wal"), await text(".serp-meta"));
  await page.click("#btn-back"); await page.waitForTimeout(40);
  await page.click("#addr"); await page.waitForTimeout(60);
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await page.waitForTimeout(60);
  check("address suggestion opens with the keyboard", await count(".serp") === 1 || await count(".pagecard") === 1 || await count(".listpage") === 1, "serp " + (await count(".serp")) + " page " + (await count(".pagecard")) + " list " + (await count(".listpage")));

  const overflow = await page.evaluate(() => ({ docW: document.documentElement.scrollWidth, winW: innerWidth, docH: document.documentElement.scrollHeight, winH: innerHeight }));
  check("no page overflow", overflow.docW === overflow.winW && overflow.docH === overflow.winH, JSON.stringify(overflow));
  check("no script errors", errors.length === 0, errors.join(" | "));
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
  await browser.close();
})();

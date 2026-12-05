const { chromium } = require(process.env.PW);
let fails = 0, passes = 0;
const check = (name, ok, detail = "") => { if (!ok) fails++; else passes++; console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  [" + detail + "]" : "")); };
(async () => {
  const browser = await chromium.launch();
  const url = require("url").pathToFileURL(require("path").join(__dirname, "..", "mockup", "index.html")).href;
  const errors = [];
  /* REDUCED=1 runs the same checks with the system's "reduce motion" setting on. */
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: process.env.REDUCED === "1" ? "reduce" : "no-preference" });
  page.setDefaultTimeout(6000);
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
  const settle = () => page.evaluate(() => window.__mo.settle());
  const load = async () => { await page.goto(url); await page.waitForTimeout(150); await settle(); };
  const text = async sel => { await settle(); return page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, sel); };
  const count = async sel => { await settle(); return page.locator(sel).count(); };
  const cat = async id => { await page.click(".set-cat[data-pane='" + id + "']"); await page.waitForTimeout(40); };
  const sw = async key => { await page.click(".switch[data-key='" + key + "']"); await page.waitForTimeout(40); };
  const sel = async (key, v) => { await page.selectOption(".set-select[data-key='" + key + "']", String(v)); await page.waitForTimeout(40); };
  const back = async () => { await page.click("#btn-back"); await page.waitForTimeout(40); };
  const openSettings = async () => {
    if (await page.isVisible(".action[data-id='settings']")) await page.click(".action[data-id='settings']");
    else { await page.click("#addr"); await page.fill("#addr", "settings"); await page.keyboard.press("Enter"); }
    await page.waitForTimeout(60);
  };

  // ---------- Home rows ----------
  await load(); await openSettings(); await cat("home");
  const rows = ["bookmarks", "history", "downloads", "calendar", "settings"];
  let n = 5;
  for (const id of rows) {
    await sw("home." + id);
    n--;
    check("home." + id + " hides its row", (await count(".action[data-id='" + id + "']")) === 0 && (await text("#count-home")) === n + " of 5 rows shown", await text("#count-home"));
  }
  check("Reset is enabled when rows are hidden", !(await page.isDisabled("#reset-home")));
  await page.click("#reset-home"); await page.waitForTimeout(40);
  check("home reset restores all rows", (await text("#count-home")) === "5 of 5 rows shown" && (await page.isDisabled("#reset-home")));
  await sw("home.engineLogo"); await back();
  check("home.engineLogo hides the engine button", (await count("#engine-btn")) === 0);
  await openSettings(); await cat("home"); await sw("home.engineLogo"); await back();
  check("home.engineLogo shows the engine button", (await count("#engine-btn")) === 1);

  // ---------- Sidebar items ----------
  await openSettings(); await cat("sidebar");
  const sideKeys = await page.locator(".set-pane[data-pane='sidebar'] .switch").evaluateAll(els => els.map(e => e.dataset.key));
  check("no switch in Settings can hide Settings", sideKeys.length === 9 && !sideKeys.some(k => /settings/.test(k)), sideKeys.join(", "));
  const items = ["newtab", "bookmarks", "history", "downloads", "tools", "calendar", "alarms", "more"];
  n = 9;
  for (const id of items) {
    await sw("sidebar." + id);
    n--;
    const label = id === "newtab" ? "New tab" : id === "more" ? "See more" : id[0].toUpperCase() + id.slice(1);
    const labels = await page.locator("#sidebar .nav-item .label").allTextContents();
    check("sidebar." + id + " hides its item", !labels.includes(label) && labels.includes("Settings") && (await text("#count-sidebar")) === n + " of 9 items shown", labels.join(", ") + " / " + (await text("#count-sidebar")));
  }
  check("Settings is the only item left", (await page.locator("#sidebar .nav-item .label").allTextContents()).join("|") === "Settings");
  check("See more takes About Browser with it", !(await page.isVisible("[data-nav='about']")) && !(await page.isVisible(".nav-item.more")));
  await page.click("#collapse"); await page.waitForTimeout(200);
  check("Settings stays when the sidebar is collapsed", await page.isVisible("[data-nav='settings']") && !(await page.isVisible(".nav-pin .label")));
  await page.click("#collapse"); await page.waitForTimeout(200);
  await sw("sidebar.today");
  check("sidebar.today hides the Today list", !(await page.isVisible("#sidebar .today")) && !(await page.isVisible(".today-item")));
  await page.click("#reset-sidebar"); await page.waitForTimeout(40);
  check("sidebar reset restores items and Today", (await text("#count-sidebar")) === "9 of 9 items shown" && (await page.isVisible("#sidebar .today")) && (await page.isVisible(".today-item")));

  // ---------- Tools ----------
  await cat("tools");
  await page.click("#btn-tools"); await page.waitForTimeout(60);
  const names = () => page.locator("#tools-panel .tool span").allTextContents();
  const all = await names();
  check("tools panel lists six tools", all.length === 6, all.join(", "));
  const toolIds = ["text", "shot", "color", "font", "element", "asset"];
  let left = 6;
  for (let i = 0; i < toolIds.length; i++) {
    await sw("tools." + toolIds[i]);
    left--;
    const now = await names();
    check("tools." + toolIds[i] + " removes its tool", now.length === left && !now.includes(all[i]), now.join(", "));
  }
  check("panel explains when all tools are off", (await text("#tools-panel")).includes("All tools are turned off"));
  for (const id of toolIds) await sw("tools." + id);
  const namesAfter = await names();
  check("tools panel lists the tools again", namesAfter.length === 6 && namesAfter.join("|") === all.join("|"), namesAfter.join(", "));
  await page.click("#btn-tools");

  // ---------- Calendar ----------
  await back();
  await page.click("#btn-calendar"); await page.waitForTimeout(60);
  const dow0 = await page.locator(".cal-dow").allTextContents();
  const t24 = await page.locator(".today-item .when").allTextContents();
  await page.keyboard.press("Escape");
  await openSettings(); await cat("calendar");
  await sel("cal.firstDay", 1); await sel("cal.timeFormat", 12);
  await back();
  const t12 = await page.locator(".today-item .when").allTextContents();
  check("cal.timeFormat switches to 12-hour", t24.some(t => /^\d{2}:\d{2}$/.test(t)) && t12.some(t => /^\d{1,2}:\d{2} (AM|PM)$/.test(t)), t12.join(", "));
  await page.click("#btn-calendar"); await page.waitForTimeout(60);
  const dow1 = await page.locator(".cal-dow").allTextContents();
  check("cal.firstDay starts the week on Monday", dow0[0] === "Su" && dow1[0] === "Mo", dow0.join(" ") + " -> " + dow1.join(" "));
  await page.keyboard.press("Escape");
  await openSettings(); await cat("calendar");
  await sel("cal.firstDay", 0); await sel("cal.timeFormat", 24);

  // ---------- Local data ----------
  await cat("data");
  const d0 = await text("#diag-status");
  await sw("data.crash");
  const d1 = await text("#diag-status");
  await sw("data.usage");
  const d2 = await text("#diag-status");
  check("data.crash and data.usage update the status", d0 === "Nothing is sent from this browser." && d1 === "Crash reports are sent to Mozilla." && d2 === "Usage data and crash reports are sent to Mozilla.", d0 + " / " + d1 + " / " + d2);
  await sw("data.crash"); await sw("data.usage");

  // ---------- Privacy ----------
  await back();
  await page.click(".tab[data-id='3']"); await page.waitForTimeout(40);
  await page.click("#omni-lead"); await page.waitForTimeout(40);
  const info0 = await text("#pop-site");
  await page.keyboard.press("Escape");
  await openSettings(); await cat("privacy");
  await sw("privacy.httpsOnly"); await sw("privacy.clearOnExit");
  await back();
  await page.click("#omni-lead"); await page.waitForTimeout(40);
  const info1 = await text("#pop-site");
  check("privacy.httpsOnly shows in site information", info0.includes("HTTPS-Only ModeOn") && info1.includes("HTTPS-Only ModeOff"));
  check("privacy.clearOnExit shows in site information", info0.includes("Kept until they expire") && info1.includes("Deleted when Browser closes"));
  await page.keyboard.press("Escape");

  // ---------- Zoom ----------
  const h0 = await page.evaluate(() => document.querySelector(".pagecard h2").getBoundingClientRect().height);
  await openSettings(); await cat("accessibility");
  await sel("a11y.zoom", 150); await back();
  const z = await page.evaluate(() => document.querySelector("#zoomwrap").style.getPropertyValue("--z"));
  const h1 = await page.evaluate(() => document.querySelector(".pagecard h2").getBoundingClientRect().height);
  check("a11y.zoom scales the page", z === "1.5" && h1 / h0 > 1.4, "--z " + z + ", heading height " + h0 + " -> " + h1);
  await openSettings(); await cat("accessibility"); await sel("a11y.zoom", 100);

  // ---------- Automatic updates ----------
  await cat("general");
  await sw("updates.auto");
  await page.click("[data-act='win-close']"); await page.click("[data-act='win-open']"); await page.waitForTimeout(80);
  check("updates.auto installs on reopen", (await text(".toast:last-child")).includes("installed automatically"), await text(".toast:last-child"));
  await openSettings(); await cat("about");
  check("About shows 0.2 after the automatic update", (await text("#about-version")) === "0.2 (mockup)", await text("#about-version"));
  await cat("general");
  await sw("updates.auto");
  await page.click("[data-act='update-check']"); await page.waitForTimeout(40);
  check("no further update after 0.2", (await text(".modal-title")) === "Up to date");
  await page.keyboard.press("Escape");

  // ---------- Pop-up animation ----------
  await openSettings(); await cat("accessibility");
  const popOpts = await page.locator(".set-select[data-key='a11y.popups'] option").allTextContents();
  check("Pop-up animation offers fade, grow and none", popOpts.join("|") === "Fade in|Grow from the button|No animation" && (await page.inputValue(".set-select[data-key='a11y.popups']")) === "fade", popOpts.join("|"));
  await sel("a11y.popups", "grow");
  check("Pop-up animation: Grow from the button is applied", (await page.evaluate(() => __mo.popups())) === "grow");
  await sel("a11y.popups", "none");
  check("Pop-up animation: No animation is applied", (await page.evaluate(() => __mo.popups())) === "none");
  await sel("a11y.popups", "fade");
  check("Pop-up animation: Fade in is applied", (await page.evaluate(() => __mo.popups())) === "fade");

  check("no script errors", errors.length === 0, errors.join(" | "));
  console.log(`\n${passes} passed, ${fails} failed`);
  await browser.close();
})();

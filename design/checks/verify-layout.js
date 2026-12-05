const { chromium } = require(process.env.PW);
const out = require("path").join(__dirname, "out") + require("path").sep;
require("fs").mkdirSync(out, { recursive: true });
let fails = 0;
const check = (name, ok, detail = "") => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  [" + detail + "]" : "")); };
// Static audit: every data-act written in the file has a matching action.
const html = require("fs").readFileSync(require("path").join(__dirname, "..", "mockup", "index.html"), "utf8");
const acts = new Set([...html.matchAll(/data-act="([a-z0-9-]+)"/g)].map(m => m[1]));
const cases = new Set([...html.matchAll(/case "([a-z0-9-]+)"/g)].map(m => m[1]));
const unhandled = [...acts].filter(a => !cases.has(a));
check("static audit: every data-act has a handler", unhandled.length === 0, unhandled.join(", "));
check("static audit: handler count", acts.size >= 40 && cases.size >= 40, acts.size + " actions, " + cases.size + " cases");
check("static audit: no Lucide-style icon strokes", !/stroke-width="1\.7"/.test(html) && !/back: '<path d="M15 5l-7 7 7 7"\/>/.test(html));
check("static audit: icon pack is Phosphor", /const PH = \{/.test(html) && /viewBox="0 0 256 256"/.test(html) && /fill='%23a9a59f'/.test(html));
check("static audit: motion libraries are inlined", /anime\.js 5\.0\.0/.test(html) && /Motion 14\.14\.0/.test(html) && /const mo = \(\(\) => \{/.test(html));
(async () => {
  const browser = await chromium.launch();
  const url = require("url").pathToFileURL(require("path").join(__dirname, "..", "mockup", "index.html")).href;
  const errors = [];
  for (const vp of [{ width: 900, height: 640 }, { width: 1280, height: 720 }]) {
    /* REDUCED=1 runs the same checks with the system's "reduce motion" setting on. */
    const page = await browser.newPage({ viewport: vp, reducedMotion: process.env.REDUCED === "1" ? "reduce" : "no-preference" });
    page.setDefaultTimeout(6000);
    page.on("pageerror", e => errors.push("pageerror: " + e.message));
    page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
    const settle = () => page.evaluate(() => window.__mo.settle());
    await page.goto(url); await page.waitForTimeout(300); await settle();
    const tag = vp.width + "x" + vp.height;
    const ov = await page.evaluate(() => ({ dw: document.documentElement.scrollWidth, w: innerWidth, dh: document.documentElement.scrollHeight, h: innerHeight }));
    check(tag + " no overflow", ov.dw === ov.w && ov.dh === ov.h, JSON.stringify(ov));
    const rot = await page.evaluate(() => getComputedStyle(document.querySelector(".nav-item.more svg")).transform);
    check(tag + " collapsed chevron points right", rot !== "none", rot);
    await page.screenshot({ path: out + "70-home-" + tag + ".png" });
    const before = await page.locator("#sidebar .nav-item .label").allTextContents();
    check(tag + " Settings is listed with See more collapsed", before.includes("Settings") && !before.includes("About Browser"), before.join(", "));
    await page.click(".nav-item.more"); await page.waitForTimeout(250); await settle();
    const labels = await page.locator("#sidebar .nav-item .label").allTextContents();
    check(tag + " See more expands", labels.includes("Settings") && labels.includes("About Browser") && labels.includes("See less"), labels.join(", "));
    const pin = await page.evaluate(() => { const p = document.querySelector(".nav-pin"); const r = p.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), getComputedStyle(p).borderTopWidth]; });
    check(tag + " pinned Settings sits outside the See more group", pin[0] > 0 && pin[1] > 0 && pin[2] === "1px", pin.join(", "));
    await page.click(".nav-item.more"); await page.waitForTimeout(200);
    await page.click(".action[data-id='settings']"); await page.waitForTimeout(80);
    await page.click(".set-cat[data-pane='home']"); await page.waitForTimeout(60);
    await page.screenshot({ path: out + "71-settings-" + tag + ".png" });
    const sc = await page.evaluate(() => { const p = document.querySelector(".set-pane"); return p ? [p.scrollHeight, p.clientHeight] : null; });
    check(tag + " settings pane exists", !!sc, JSON.stringify(sc));
    await page.click("#btn-back"); await page.waitForTimeout(60);
    await page.click("[data-act='win-max']"); await page.waitForTimeout(80); await settle();
    const b = await page.evaluate(() => { const r = document.querySelector("#app").getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; });
    check(tag + " windowed frame fits the viewport", b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= vp.width && b[1] + b[3] <= vp.height, b.join(","));
    await page.screenshot({ path: out + "72-windowed-" + tag + ".png" });
    await page.close();
  }

  // DOM audit: visit the main states and look for buttons without a handler.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(6000);
    page.on("pageerror", e => errors.push("pageerror: " + e.message));
    page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
    await page.goto(url); await page.waitForTimeout(200);
    await page.evaluate(() => window.__mo.settle());
    const dead = [];
    let states = 0, buttons = 0;
    const audit = async label => {
      states++;
      /* #fx holds fading copies of closed things; they are not part of the interface. */
      const list = await page.evaluate(() => Array.from(document.querySelectorAll("button"))
        .filter(b => !b.closest("#fx") && !b.dataset.act && b.type !== "submit").map(b => b.outerHTML.slice(0, 70)));
      buttons += await page.evaluate(() => Array.from(document.querySelectorAll("button")).filter(b => !b.closest("#fx")).length);
      if (list.length) dead.push(label + ": " + list.join(" | "));
    };
    const esc = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(40); };
    await audit("home");
    await page.click(".tab[data-id='2']"); await page.waitForTimeout(40); await audit("results");
    await page.click(".tab[data-id='3']"); await page.waitForTimeout(40); await audit("page");
    await page.click("#omni-lead"); await page.waitForTimeout(40); await audit("site information"); await esc();
    await page.click("#btn-tools"); await page.waitForTimeout(40); await audit("tools panel");
    await page.click("#btn-tools");
    await page.click("#btn-calendar"); await page.waitForTimeout(40); await audit("calendar"); await esc();
    await page.click("#btn-alarms"); await page.waitForTimeout(40); await audit("alarms");
    await page.click("[data-act='alarm-new']"); await page.waitForTimeout(40); await audit("new alarm form"); await esc();
    await page.click(".tab[data-id='1']"); await page.waitForTimeout(40);
    await page.click(".action[data-id='settings']"); await page.waitForTimeout(60);
    const panes = await page.locator(".set-cat").evaluateAll(els => els.map(e => e.dataset.pane));
    for (const p of panes) { await page.click(".set-cat[data-pane='" + p + "']"); await page.waitForTimeout(30); await audit("settings " + p); }
    await page.click("#btn-back"); await page.waitForTimeout(40);
    for (const id of ["downloads", "bookmarks", "history"]) {
      await page.click("[data-nav='" + id + "']"); await page.waitForTimeout(60); await audit(id + " list");
    }
    await page.click("[data-act='win-close']"); await page.waitForTimeout(40); await page.evaluate(() => window.__mo.settle()); await audit("closed");
    await page.click("[data-act='win-open']"); await page.waitForTimeout(60); await page.evaluate(() => window.__mo.settle()); await audit("reopened with banner");
    await page.click("[data-act='win-min']"); await page.waitForTimeout(40); await audit("minimized");
    await page.click("[data-act='win-restore']"); await page.waitForTimeout(40);
    check("DOM audit: no button without a handler", dead.length === 0, dead.join(" || "));
    check("DOM audit: states visited", states >= 20, states + " states, " + buttons + " buttons seen");
    await page.close();
  }
  check("no script errors", errors.length === 0, errors.join(" | "));
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
  await browser.close();
})();

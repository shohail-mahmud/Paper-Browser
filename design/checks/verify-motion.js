/* Motion and icon checks for the mockup.
   Drives the mockup in headless Chromium and asserts what the motion layer does:
   what moves, what it starts from, that it settles without leaving inline styles behind,
   that closing never waits, and that nothing moves when Reduce motion is on. */
const { chromium } = require(process.env.PW);
const path = require("path"), fs = require("fs"), url = require("url");
const out = path.join(__dirname, "out") + path.sep;
fs.mkdirSync(out, { recursive: true });
let fails = 0, passes = 0;
const check = (name, ok, detail = "") => { if (!ok) fails++; else passes++; console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  [" + detail + "]" : "")); };

/* ---------- static audit ---------- */
const html = fs.readFileSync(path.join(__dirname, "..", "mockup", "index.html"), "utf8");
const table = html.match(/const PH = \{([\s\S]*?)\n\s*\};/);
let PH = {};
try { PH = table ? new Function("return {" + table[1] + "}")() : {}; } catch (e) { PH = {}; }
const named = [...new Set([...html.matchAll(/icon\("([a-z-]+)"/g)].map(m => m[1]))];
const missing = named.filter(k => !PH[k]);
check("static audit: every named icon is in the Phosphor table", !!table && named.length > 20 && missing.length === 0,
  missing.length ? "missing: " + missing.join(", ") : Object.keys(PH).length + " icons in the table, " + named.length + " named in the code");
const external = html.match(/<(?:script|link|img|iframe)[^>]+(?:src|href)=["']https?:[^"']+/g) || [];
check("static audit: the mockup requests nothing from the network", external.length === 0 && !/url\(\s*["']?https?:/.test(html) && !/@import/.test(html), external.join(", "));

(async () => {
  const browser = await chromium.launch();
  const file = url.pathToFileURL(path.join(__dirname, "..", "mockup", "index.html")).href;
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(6000);
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
  const settle = () => page.evaluate(() => window.__mo.settle());
  const state = () => page.evaluate(() => ({
    busy: __mo.busy(), off: __mo.off(),
    anims: document.getAnimations().length,
    fx: document.querySelector("#fx").children.length
  }));
  const shot = async name => { await settle(); await page.screenshot({ path: out + name }); };
  /* waits until the element is animating, then reads what it looks like mid-flight */
  const flying = async sel => {
    try { await page.waitForFunction(s => { const e = document.querySelector(s); return e && e.getAnimations().length > 0; }, sel, { timeout: 1500 }); }
    catch (e) { return null; }
    return page.evaluate(s => {
      const e = document.querySelector(s), cs = getComputedStyle(e);
      return { anims: e.getAnimations().length, clip: cs.clipPath, opacity: +cs.opacity, transform: cs.transform, origin: cs.transformOrigin };
    }, sel);
  };
  /* how far the highlight for `hl` is from the box `sel` */
  const box = (sel, hl) => page.evaluate(([s, h]) => {
    const a = document.querySelector(s), b = document.querySelector(h);
    if (!a || !b) return null;
    const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    return { dx: Math.round(q.x - p.x), dy: Math.round(q.y - p.y), dw: Math.round(q.width - p.width), dh: Math.round(q.height - p.height), inline: b.getAttribute("style") || "" };
  }, [sel, hl]);
  const onTarget = b => b && Math.abs(b.dx) <= 1 && Math.abs(b.dy) <= 1 && Math.abs(b.dw) <= 1 && Math.abs(b.dh) <= 1 && !/transform/.test(b.inline);

  /* ---------- libraries ---------- */
  await page.goto(file);
  await page.waitForTimeout(120);
  const libs = await page.evaluate(() => ({
    motion: typeof Motion === "object" && typeof Motion.animate === "function" && typeof Motion.spring === "function",
    anime: typeof anime === "object" && typeof anime.animate === "function" && typeof anime.stagger === "function",
    layer: typeof __mo === "object" && typeof __mo.settle === "function" && typeof __mo.mark === "function",
    files: document.querySelectorAll("script[src]").length
  }));
  check("Motion, anime.js and the motion layer are inlined", libs.motion && libs.anime && libs.layer && libs.files === 0, JSON.stringify(libs));

  /* ---------- load ---------- */
  const boot = await state();
  const moving = await page.evaluate(() => [...document.querySelectorAll(".title .ch")].filter(c => c.style.transform).length);
  check("motion starts on load", boot.busy && !boot.off && moving > 0, JSON.stringify({ ...boot, titleCharsMoving: moving }));
  await settle();
  const home = await state();
  check("everything settles", !home.busy && home.anims === 0 && home.fx === 0, JSON.stringify(home));
  const title = await page.evaluate(() => {
    const chars = [...document.querySelectorAll(".title .ch")];
    return { n: chars.length, text: chars.map(c => c.textContent).join(""), left: chars.filter(c => c.style.transform || c.style.opacity).length };
  });
  check("homepage title rises one character at a time", title.n === 7 && title.text === "Browser" && title.left === 0, JSON.stringify(title));
  const rows = await page.evaluate(() => [...document.querySelectorAll(".search, .action")].filter(e => e.style.transform || e.style.opacity).length);
  check("homepage rows leave no inline styles", rows === 0, String(rows));
  await shot("70-motion-home.png");

  /* ---------- icons ---------- */
  const icons = async () => page.evaluate(() => {
    const list = [...document.querySelectorAll("svg")].filter(s => !s.closest("#fx") && !s.classList.contains("brand-mark") && !s.classList.contains("duck"));
    return {
      n: list.length,
      wrong: list.filter(s => s.getAttribute("viewBox") !== "0 0 256 256" || s.getAttribute("fill") !== "currentColor").length,
      empty: list.filter(s => s.children.length === 0).length
    };
  });
  const ic1 = await icons();
  check("every drawn icon comes from the Phosphor table", ic1.n > 30 && ic1.wrong === 0 && ic1.empty === 0, JSON.stringify(ic1));

  /* ---------- tab highlight ---------- */
  const t1 = await box(".tab[aria-selected='true']", ".tab-hl");
  check("tab highlight sits under the active tab", onTarget(t1), JSON.stringify(t1));
  await page.locator("#tabs .tab").nth(1).click();
  const slide = await flying(".tab-hl");
  check("tab highlight slides to the new tab", !!slide && slide.transform !== "none", JSON.stringify(slide));
  await settle();
  const t2 = await box(".tab[aria-selected='true']", ".tab-hl");
  check("tab highlight ends under the new tab", onTarget(t2), JSON.stringify(t2));
  await page.locator("#tabs .tab").nth(0).click();
  await settle();

  /* ---------- popover ---------- */
  const setPopups = async v => {
    if (!(await page.locator(".settings").count())) { await page.click("[data-nav='settings']"); await settle(); }
    await page.click(".set-cat[data-pane='accessibility']");
    await page.selectOption(".set-select[data-key='a11y.popups']", v);
    await page.click("#btn-back"); await settle();
  };
  check("Pop-up animation defaults to Fade in", (await page.evaluate(() => __mo.popups())) === "fade");
  await page.click("#btn-calendar");
  const grow = await flying("#pop-calendar");
  check("popover fades in from its button", !!grow && grow.clip === "none" && grow.opacity < 1 && grow.transform !== "none" && /\s0px$/.test(grow.origin) && parseFloat(grow.origin) > 0, JSON.stringify(grow));
  await settle();
  const pop = await page.evaluate(() => {
    const p = document.querySelector("#pop-calendar"), r = p.getBoundingClientRect(), cs = getComputedStyle(p);
    return { inline: p.getAttribute("style") || "", rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], transform: cs.transform, clip: cs.clipPath, opacity: +cs.opacity };
  });
  check("popover settles in place with nothing left behind", pop.rect[2] === 300 && pop.rect[3] > 400 && pop.transform === "none" && pop.opacity === 1 && !/clip-path|opacity|transform/.test(pop.inline), JSON.stringify(pop));
  await shot("71-motion-popover.png");
  await page.keyboard.press("Escape");
  const closing = await page.evaluate(() => ({ hidden: document.querySelector("#pop-calendar").hidden, fx: document.querySelector("#fx").children.length }));
  check("closing hides the popover at once and leaves a fading copy", closing.hidden && closing.fx === 1, JSON.stringify(closing));
  const gone = await page.waitForFunction(() => document.querySelector("#fx").children.length === 0 && document.getAnimations().length === 0, null, { timeout: 2500 }).then(() => true, () => false);
  check("the fading copy is removed", gone);

  /* ---------- Pop-up animation: Grow from the button ---------- */
  await setPopups("grow");
  check("Pop-up animation: Grow from the button is applied", (await page.evaluate(() => __mo.popups())) === "grow");
  await page.click("#btn-calendar");
  const morph = await flying("#pop-calendar");
  check("with Grow from the button the popover morphs out of its button", !!morph && /inset\(/.test(morph.clip) && morph.opacity < 1 && morph.transform !== "none", JSON.stringify(morph));
  await settle();
  const pop2 = await page.evaluate(() => { const p = document.querySelector("#pop-calendar"), cs = getComputedStyle(p); return { inline: p.getAttribute("style") || "", transform: cs.transform, opacity: +cs.opacity }; });
  check("the morphed popover settles with nothing left behind", pop2.transform === "none" && pop2.opacity === 1 && !/clip-path|opacity|transform/.test(pop2.inline), JSON.stringify(pop2));
  await page.keyboard.press("Escape");
  const gone2 = await page.waitForFunction(() => document.querySelector("#fx").children.length === 0 && document.getAnimations().length === 0, null, { timeout: 2500 }).then(() => true, () => false);
  check("the morphed popover's fading copy is removed", gone2);

  /* ---------- Pop-up animation: No animation ---------- */
  await setPopups("none");
  check("Pop-up animation: No animation is applied", (await page.evaluate(() => __mo.popups())) === "none");
  await page.click("#btn-calendar");
  const none = await page.evaluate(() => { const p = document.querySelector("#pop-calendar"); return { hidden: p.hidden, anims: p.getAnimations().length, inline: p.getAttribute("style") || "" }; });
  check("with No animation the popover opens without animating", !none.hidden && none.anims === 0 && !/clip-path|opacity|transform/.test(none.inline), JSON.stringify(none));
  await page.keyboard.press("Escape");
  const noneClose = await page.evaluate(() => ({ hidden: document.querySelector("#pop-calendar").hidden, fx: document.querySelector("#fx").children.length }));
  check("with No animation closing leaves no fading copy", noneClose.hidden && noneClose.fx === 0, JSON.stringify(noneClose));
  await setPopups("fade");

  /* ---------- Settings highlight ---------- */
  await page.click("[data-nav='settings']");
  await settle();
  await page.click(".set-cat[data-pane='privacy']");
  const cat = await flying(".cat-hl");
  check("Settings highlight slides to the chosen category", !!cat && cat.transform !== "none", JSON.stringify(cat));
  await settle();
  const c1 = await box(".set-cat[aria-current='true']", ".cat-hl");
  check("Settings highlight ends on the chosen category", onTarget(c1) && /privacy/.test(await page.getAttribute(".set-cat[aria-current='true']", "data-pane")), JSON.stringify(c1));
  await page.hover(".set-cat[data-pane='search']");
  const hov = await flying(".cat-hl");
  await page.click(".set-cat[data-pane='search']");
  await settle();
  const c2 = await box(".set-cat[aria-current='true']", ".cat-hl");
  check("clicking a category while its highlight is moving still lands on it", !!hov && onTarget(c2) && /search/.test(await page.getAttribute(".set-cat[aria-current='true']", "data-pane")), JSON.stringify(c2));
  await page.hover(".set-cat[data-pane='appearance']");
  await settle();
  const c3 = await box(".set-cat[data-pane='appearance']", ".cat-hl");
  await page.mouse.move(700, 300);                 /* leave the category list */
  await settle();
  const c4 = await box(".set-cat[aria-current='true']", ".cat-hl");
  check("hovering moves the highlight and leaving returns it", onTarget(c3) && onTarget(c4) && /search/.test(await page.getAttribute(".set-cat[aria-current='true']", "data-pane")), JSON.stringify([c3, c4]));
  await shot("72-motion-settings.png");
  const ic2 = await icons();
  check("Settings icons come from the Phosphor table too", ic2.n > 30 && ic2.wrong === 0 && ic2.empty === 0, JSON.stringify(ic2));

  /* ---------- dialog ---------- */
  await page.click(".set-cat[data-pane='data']");
  await page.click("[data-act='data-export']");
  const dlg = await flying(".modal");
  check("dialog fades in", !!dlg && dlg.clip === "none" && dlg.opacity < 1, JSON.stringify(dlg));
  await settle();
  const modal = await page.evaluate(() => {
    const m = document.querySelector(".modal"), cs = getComputedStyle(m), b = document.querySelector(".modal-backdrop");
    return { inline: m.getAttribute("style") || "", transform: cs.transform, clip: cs.clipPath, opacity: +cs.opacity, backdrop: +getComputedStyle(b).opacity, hidden: b.hidden };
  });
  check("dialog settles with nothing left behind", !modal.hidden && modal.transform === "none" && modal.opacity === 1 && modal.backdrop === 1 && !/clip-path|opacity|transform/.test(modal.inline), JSON.stringify(modal));
  await page.keyboard.press("Escape");
  const mclose = await page.evaluate(() => ({ hidden: document.querySelector(".modal-backdrop").hidden, fx: document.querySelector("#fx").children.length }));
  check("closing the dialog hides it at once and leaves a fading copy", mclose.hidden && mclose.fx === 1, JSON.stringify(mclose));
  const mgone = await page.waitForFunction(() => document.querySelector("#fx").children.length === 0 && document.getAnimations().length === 0, null, { timeout: 2500 }).then(() => true, () => false);
  check("the dialog's fading copy is removed", mgone);
  await setPopups("grow");
  await page.click("[data-nav='settings']"); await settle();
  await page.click(".set-cat[data-pane='data']");
  await page.click("[data-act='data-export']");
  const dlg2 = await flying(".modal");
  check("with Grow from the button the dialog morphs out of its button", !!dlg2 && /inset\(/.test(dlg2.clip) && dlg2.opacity < 1 && dlg2.transform !== "none", JSON.stringify(dlg2));
  await settle();
  await page.keyboard.press("Escape");
  const mgone2 = await page.waitForFunction(() => document.querySelector("#fx").children.length === 0 && document.getAnimations().length === 0, null, { timeout: 2500 }).then(() => true, () => false);
  check("the morphed dialog's fading copy is removed", mgone2);
  await setPopups("fade");

  /* ---------- press feedback ---------- */
  await settle();
  const rb = await page.locator("#btn-reload").boundingBox();
  await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(70);
  const down = await page.evaluate(() => getComputedStyle(document.querySelector("#btn-reload")).transform);
  const scale = (() => { const m = down.match(/matrix\(([\d.]+)/); return m ? +m[1] : 1; })();
  check("a pressed button shrinks", scale < 0.99 && scale > 0.9, down);
  await page.mouse.up();
  await settle();
  const up = await page.evaluate(() => { const e = document.querySelector("#btn-reload"); return { inline: e.style.transform, computed: getComputedStyle(e).transform }; });
  check("a released button returns to rest", up.inline === "" && up.computed === "none", JSON.stringify(up));

  /* ---------- Reduce motion ---------- */
  await page.click("[data-nav='settings']");
  await settle();
  await page.click(".set-cat[data-pane='accessibility']");
  await page.click(".switch[data-key='a11y.reduceMotion']");
  await settle();
  const off1 = await page.evaluate(() => ({ off: __mo.off(), cls: document.querySelector("#app").classList.contains("reduce-motion") }));
  check("Reduce motion switches the motion layer off", off1.off && off1.cls, JSON.stringify(off1));
  await page.click("#btn-calendar");
  await page.waitForTimeout(60);
  const still = await page.evaluate(() => {
    const p = document.querySelector("#pop-calendar");
    return { hidden: p.hidden, anims: document.getAnimations().length, inline: p.getAttribute("style") || "", busy: __mo.busy() };
  });
  check("with Reduce motion the popover opens without animating", !still.hidden && still.anims === 0 && still.busy === false && !/clip-path|opacity|transform/.test(still.inline), JSON.stringify(still));
  await page.keyboard.press("Escape");
  const still2 = await page.evaluate(() => ({ hidden: document.querySelector("#pop-calendar").hidden, fx: document.querySelector("#fx").children.length, anims: document.getAnimations().length }));
  check("with Reduce motion closing leaves no fading copy", still2.hidden && still2.fx === 0 && still2.anims === 0, JSON.stringify(still2));
  /* ---------- nothing moves under Reduce motion ---------- */
  /* A tour of everything that animates, with counters watching for any CSS transition, CSS
     animation, Motion animation, anime.js transform write or fading copy while reduce motion is on. */
  const watch = pg => pg.evaluate(() => {
    const w = window.__watch = { events: 0, names: [], maxAnims: 0, maxFx: 0, busy: 0, writes: 0, frames: 0 };
    for (const type of ["transitionrun", "transitionstart", "animationstart", "animationiteration"])
      document.addEventListener(type, e => { w.events++; if (w.names.length < 6) w.names.push(type + " " + (e.target.getAttribute("class") || e.target.tagName)); }, true);
    const tx = v => { const m = /transform:\s*([^;]+)/.exec(v || ""); return m ? m[1].trim() : ""; };
    new MutationObserver(list => {
      for (const m of list) {
        const el = m.target;
        if (el.closest && el.closest("#fx")) continue;
        if (tx(el.style.cssText) !== tx(m.oldValue)) w.writes++;
      }
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["style"], attributeOldValue: true });
    const tick = () => {
      w.frames++;
      const a = document.getAnimations().length; if (a > w.maxAnims) w.maxAnims = a;
      const f = document.querySelector("#fx").children.length; if (f > w.maxFx) w.maxFx = f;
      if (__mo.busy()) w.busy++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const report = pg => pg.evaluate(() => {
    const w = window.__watch, styled = [];
    for (const el of document.querySelectorAll("*")) {
      for (const ps of [null, "::before", "::after"]) {
        const cs = getComputedStyle(el, ps);
        if (cs.animationName !== "none" || cs.transitionDuration.split(",").some(d => parseFloat(d) > 0)) {
          if (styled.length < 6) styled.push((ps ? ps + " of " : "") + el.tagName.toLowerCase() + "." + (el.getAttribute("class") || ""));
        }
      }
    }
    return {
      events: w.events, names: w.names, maxAnims: w.maxAnims, maxFx: w.maxFx, busy: w.busy, writes: w.writes, frames: w.frames,
      styled,
      transforms: [...document.querySelectorAll("*")].filter(e => !e.closest("#fx") && e.style.transform).length,
      fx: document.querySelector("#fx").children.length
    };
  });
  const tour = async pg => {
    const failed = [];
    const step = async (label, fn) => {
      try { await fn(); } catch (e) { failed.push(label + ": " + String(e.message || e).split("\n")[0].slice(0, 90)); }
      await pg.waitForTimeout(45);
    };
    const click = (sel, opt) => pg.click(sel, Object.assign({ timeout: 2500 }, opt));
    const esc = () => pg.keyboard.press("Escape");
    const press = async sel => {
      const b = await pg.locator(sel).boundingBox();
      await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await pg.mouse.down(); await pg.waitForTimeout(70); await pg.mouse.up();
    };
    if (await pg.locator(".settings").count()) await step("leave Settings", () => click("#btn-back"));
    await step("home search", async () => { await click("#q"); await pg.keyboard.type("gecko"); });
    await step("home search close", esc);
    await step("engine menu", () => click("#engine-btn"));
    await step("engine menu close", esc);
    await step("reload", () => press("#btn-reload"));
    await step("calendar", () => click("#btn-calendar"));
    await step("calendar next", () => click("[data-act='cal-next']"));
    await step("calendar today", () => click("[data-act='cal-today']"));
    await step("task", () => click(".task .box"));
    await step("calendar close", esc);
    await step("alarms", () => click("#btn-alarms"));
    await step("alarm switch", () => click("[data-act='alarm-toggle']"));
    await step("alarm form", () => click("[data-act='alarm-new']"));
    await step("alarm ring", () => click("[data-act='alarm-test']"));
    await step("ring snooze", () => click(".modal .btn"));
    await step("alarms close", esc);
    await step("address bar", async () => { await click("#addr"); await pg.keyboard.type("fire"); });
    await step("address bar close", esc);
    await step("bookmarks", () => click("#btn-bookmarks"));
    await step("bookmark row", () => click(".lrow.click"));
    await step("back", () => click("#btn-back"));
    await step("back", () => click("#btn-back"));
    await step("downloads", () => click("#btn-downloads"));
    await step("simulate download", () => click("[data-act='dl-sim']"));
    await step("back", () => click("#btn-back"));
    const tabs = await pg.locator("#tabs .tab").count();
    for (let i = 1; i < tabs; i++) await step("tab " + (i + 1), () => pg.locator("#tabs .tab").nth(i).click({ timeout: 2500 }));
    await step("first tab", () => pg.locator("#tabs .tab").nth(0).click({ timeout: 2500 }));
    await step("new tab", () => click(".tab-new"));
    await step("close tab", () => click(".tab[aria-selected='true'] [data-act='close-tab']"));
    await step("site page", () => click(".tab[data-id='3']"));
    await step("site info", () => click("#omni-lead"));
    await step("zoom in", () => click("[data-act='zoom-in']"));
    await step("zoom out", () => click("[data-act='zoom-out']"));
    await step("zoom reset", () => click("[data-act='zoom-reset']"));
    await step("site info close", esc);
    await step("tools", () => click("#btn-tools"));
    await step("tool", () => click("[data-act='tool']:not([disabled])"));
    await step("tools close", () => click("#btn-tools"));
    await step("first tab", () => pg.locator("#tabs .tab").nth(0).click({ timeout: 2500 }));
    await step("see more", () => click(".nav-item.more"));
    await step("see less", () => click(".nav-item.more"));
    await step("collapse", () => click("#collapse"));
    await step("expand", () => click("#collapse"));
    await step("settings", () => click("[data-nav='settings']"));
    for (const id of ["home", "sidebar", "tools", "calendar", "alarms", "data", "general", "search", "privacy", "appearance", "downloads", "accessibility", "about"])
      await step("category " + id, () => click(".set-cat[data-pane='" + id + "']"));
    await step("hover", () => pg.hover(".set-cat[data-pane='search']", { timeout: 2500 }));
    await step("sidebar pane", () => click(".set-cat[data-pane='sidebar']"));
    await step("switch off", () => click(".switch[data-key='sidebar.newtab']"));
    await step("reset", () => click("#reset-sidebar"));
    await step("select", async () => {
      await pg.selectOption(".set-select[data-key='sidebar.position']", "right", { timeout: 2500 });
      await pg.selectOption(".set-select[data-key='sidebar.position']", "left", { timeout: 2500 });
    });
    await step("filter", async () => { await click("#set-find"); await pg.keyboard.type("zoom"); });
    await step("filter clear", esc);
    await step("export", async () => { await click(".set-cat[data-pane='data']"); await click("[data-act='data-export']"); });
    await step("export close", esc);
    await step("clear data", async () => { await click("[data-act='data-clear']"); await click(".modal .btn.primary"); });
    await step("back", () => click("#btn-back"));
    await step("maximise", () => click("[data-act='win-max']"));
    await step("minimise", () => click("[data-act='win-min']"));
    await step("restore", () => click("[data-act='win-restore']"));
    await step("maximise", () => click("[data-act='win-max']"));
    await step("close", () => click("[data-act='win-close']"));
    await step("open", () => click("[data-act='win-open']"));
    await pg.evaluate(() => window.__mo.settle());
    return failed;
  };
  const quiet = (label, r, failed) => {
    check(label + ": the tour ran", failed.length === 0, failed.join(" | "));
    check(label + ": no CSS transition or animation starts", r.events === 0 && r.styled.length === 0, JSON.stringify({ events: r.events, names: r.names, styled: r.styled }));
    check(label + ": no Motion or anime.js animation runs", r.maxAnims === 0 && r.busy === 0 && r.writes === 0 && r.maxFx === 0, JSON.stringify({ maxAnims: r.maxAnims, busyFrames: r.busy, frames: r.frames, transformWrites: r.writes, maxFx: r.maxFx }));
    check(label + ": nothing is left half-way", r.transforms === 0 && r.fx === 0, JSON.stringify({ inlineTransforms: r.transforms, fx: r.fx }));
  };
  const RM = ".switch[data-key='a11y.reduceMotion']";
  const flip = pg => pg.evaluate(sel => document.querySelector(sel).click(), RM);

  await watch(page);
  const f1 = await tour(page);
  quiet("Reduce motion", await report(page), f1);
  await page.click("[data-nav='settings']");
  await page.click(".set-cat[data-pane='accessibility']");
  await page.click(RM);
  await settle();
  check("Reduce motion can be switched off again", await page.evaluate(() => !__mo.off()));

  /* ---------- switching it on while something is moving ---------- */
  await page.click("[data-nav='settings']"); await settle();
  await page.click(".set-cat[data-pane='data']");
  await page.click("[data-act='data-export']");
  await page.waitForFunction(() => { const m = document.querySelector(".modal"); return m && m.getAnimations().length > 0; }, null, { timeout: 1500 }).catch(() => {});
  await flip(page);
  await page.waitForTimeout(150);
  const mid1 = await page.evaluate(() => {
    const m = document.querySelector(".modal"), b = document.querySelector(".modal-backdrop");
    return { off: __mo.off(), hidden: b.hidden, inline: m.getAttribute("style") || "", backdrop: b.getAttribute("style") || "", anims: document.getAnimations().length, fx: document.querySelector("#fx").children.length, busy: __mo.busy() };
  });
  check("Reduce motion switched on mid-dialog stops it cleanly", mid1.off && !mid1.hidden && mid1.anims === 0 && mid1.fx === 0 && !mid1.busy && !/clip-path|opacity|transform/.test(mid1.inline) && !/opacity|transform/.test(mid1.backdrop), JSON.stringify(mid1));
  await page.keyboard.press("Escape");
  await flip(page);                                   /* motion on again */
  const rbox = await page.locator("#btn-reload").boundingBox();
  await page.mouse.move(rbox.x + rbox.width / 2, rbox.y + rbox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(70);
  const held = await page.evaluate(() => getComputedStyle(document.querySelector("#btn-reload")).transform);
  await flip(page);                                   /* reduce motion while the button is held */
  await page.mouse.up();
  await page.waitForTimeout(150);
  const mid2 = await page.evaluate(() => { const e = document.querySelector("#btn-reload"); return { off: __mo.off(), inline: e.style.transform, computed: getComputedStyle(e).transform }; });
  check("Reduce motion switched on while a button is held releases it", /matrix\(0\.9/.test(held) && mid2.off && mid2.inline === "" && mid2.computed === "none", JSON.stringify({ held, ...mid2 }));
  await flip(page);
  await page.click(".set-cat[data-pane='sidebar']");
  await page.click(".switch[data-key='sidebar.newtab']");
  await page.waitForTimeout(40);
  const counting = await page.evaluate(() => document.querySelector("#count-sidebar .num").textContent);
  await flip(page);
  await page.waitForTimeout(150);
  const mid3 = await page.evaluate(() => ({ off: __mo.off(), text: document.querySelector("#count-sidebar").textContent.trim(), anims: document.getAnimations().length }));
  check("Reduce motion switched on mid-count lands on the final number", /^\d$/.test(counting) && mid3.off && mid3.anims === 0 && mid3.text === "8 of 9 items shown", JSON.stringify({ counting, ...mid3 }));
  await flip(page);

  /* the system setting changes while the mockup is open */
  await page.click("#btn-calendar");
  await page.waitForFunction(() => { const p = document.querySelector("#pop-calendar"); return p && p.getAnimations().length > 0; }, null, { timeout: 1500 }).catch(() => {});
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(150);
  const mid4 = await page.evaluate(() => {
    const p = document.querySelector("#pop-calendar");
    return { off: __mo.off(), hidden: p.hidden, inline: p.getAttribute("style") || "", anims: document.getAnimations().length, fx: document.querySelector("#fx").children.length, transforms: [...document.querySelectorAll("*")].filter(e => !e.closest("#fx") && e.style.transform).length };
  });
  check("the system's setting switching on mid-animation stops it cleanly", mid4.off && !mid4.hidden && mid4.anims === 0 && mid4.fx === 0 && mid4.transforms === 0 && !/clip-path|opacity|transform/.test(mid4.inline), JSON.stringify(mid4));
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  /* ---------- system setting ---------- */
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
  const p2 = await ctx.newPage();
  await p2.goto(file);
  await p2.waitForTimeout(150);
  const sys1 = await p2.evaluate(() => ({ off: __mo.off(), moving: [...document.querySelectorAll(".title .ch")].filter(c => c.style.transform).length }));
  await p2.click("#btn-calendar");
  await p2.waitForTimeout(60);
  const sys2 = await p2.evaluate(() => { const p = document.querySelector("#pop-calendar"); return { hidden: p.hidden, anims: document.getAnimations().length, inline: p.getAttribute("style") || "" }; });
  check("the system's reduce-motion setting turns motion off", sys1.off && sys1.moving === 0 && !sys2.hidden && sys2.anims === 0 && !/clip-path|opacity|transform/.test(sys2.inline), JSON.stringify([sys1, sys2]));
  await p2.keyboard.press("Escape");
  await watch(p2);
  const f2 = await tour(p2);
  quiet("system setting", await report(p2), f2);
  await ctx.close();

  /* ---------- control: the same tour with motion on does animate ---------- */
  const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: "no-preference" });
  const p3 = await ctx3.newPage();
  await p3.goto(file);
  await p3.waitForTimeout(400);
  await watch(p3);
  const f3 = await tour(p3);
  const r3 = await report(p3);
  check("control: the same tour with motion on animates", f3.length === 0 && r3.events > 0 && r3.maxAnims > 0 && r3.writes > 0 && r3.maxFx > 0, JSON.stringify({ failed: f3, events: r3.events, maxAnims: r3.maxAnims, transformWrites: r3.writes, maxFx: r3.maxFx }));
  await ctx3.close();

  check("no script errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log("\n" + passes + " passed, " + fails + " failed");
  process.exit(fails ? 1 : 0);
})();

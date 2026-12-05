"use strict";
/* Motion. Every animation of the interface goes through this layer, so "Reduce motion" and the
   pop-up animation setting have one place to take effect. Closing things fade out as a copy laid
   over the window, because the real element is hidden at once. */
const mo = (() => {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const EASE = "cubic-bezier(.22,.8,.3,1)";
  const SPRING = "cubic-bezier(.34,1.56,.64,1)";
  const live = new Set();
  let reduce = false, popups = "fade", quiet = false, trigger = null, pageDir = null;

  const off = () => reduce || mq.matches;
  const fx = () => $("#fx");
  const run = (el, frames, opts) => {
    if (!el || !el.animate) return null;
    const a = el.animate(frames, opts);
    live.add(a);
    const done = () => live.delete(a);
    a.finished.then(done, done);
    return a;
  };
  const settle = (el, frames, opts) => run(el, [frames[0], frames[1] || {}], opts);

  /* A copy of a closing element fades out above everything. */
  const exit = (el, to, opts = { duration: 150, easing: "ease-in" }) => {
    if (!el || el.hidden || quiet || off() || !el.animate) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const g = el.cloneNode(true);
    g.removeAttribute("id");
    g.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
    g.hidden = false;
    g.style.cssText += `;position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;z-index:60;pointer-events:none;`;
    fx().appendChild(g);
    const a = g.animate([{ opacity: 1, transform: "none" }, { opacity: 0, ...to }], opts);
    const rm = () => g.remove();
    a.finished.then(rm, rm);
    setTimeout(rm, opts.duration + 300);
  };
  const growFrom = (el, from) => {
    if (!from) return "50% 0%";
    const r = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.width, from.left + from.width / 2 - r.left));
    const y = Math.max(0, Math.min(r.height, from.top + from.height / 2 - r.top));
    return `${x}px ${y}px`;
  };

  /* ---- Popovers, menus and dialogs ---- */
  const popIn = (el, from) => {
    if (!el || popups === "none" || off()) return;
    if (popups === "grow") {
      el.style.transformOrigin = growFrom(el, from);
      settle(el, [{ opacity: 0, transform: "scale(.9)" }, { opacity: 1, transform: "none" }], { duration: 190, easing: EASE });
    } else {
      settle(el, [{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 160, easing: "ease-out" });
    }
  };
  const popOut = el => exit(el, { transform: "scale(.97)" });
  const modalIn = (el, from) => {
    if (!el || popups === "none" || off()) return;
    const box = el.firstElementChild || el;
    if (popups === "grow") {
      box.style.transformOrigin = growFrom(box, from);
      settle(box, [{ opacity: 0, transform: "scale(.92)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: EASE });
    } else {
      settle(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
    }
  };
  const modalOut = el => exit(el, {});
  const dropIn = (el, rows) => {
    if (!el || off()) return;
    settle(el, [{ opacity: 0, transform: "translateY(-6px) scale(.985)" }, { opacity: 1, transform: "none" }], { duration: 160, easing: "ease-out" });
    if (rows) Array.from(rows).forEach((row, i) =>
      settle(row, [{ opacity: 0, transform: "translateX(-8px)" }, { opacity: 1, transform: "none" }], { duration: 200, delay: i * 16, easing: "ease-out" }));
  };
  const dropOut = el => exit(el, { transform: "translateY(-4px)" });
  const ghostOut = el => exit(el, { transform: "translateX(-14px)" });

  /* ---- Bars and panels ---- */
  const toastIn = el => settle(el, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
  const toastOut = el => exit(el, { transform: "translateY(8px)" });
  const bannerIn = el => settle(el, [{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
  const bannerOut = el => exit(el, { transform: "translateY(-6px)" });
  const panelIn = (el, side) => settle(el, [{ opacity: 0, transform: `translateX(${side === "right" ? 16 : -16}px)` }, { opacity: 1, transform: "none" }], { duration: 200, easing: EASE });
  const panelOut = (el, side) => exit(el, { transform: `translateX(${side === "right" ? 16 : -16}px)` }, { duration: 170 });

  /* ---- Sheets and full-screen layers ---- */
  const sheetIn = el => settle(el, [{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 260, easing: EASE });
  const sheetOut = el => exit(el, { transform: "translateY(40px)" }, { duration: 180, easing: "ease-in" });
  const fullIn = el => settle(el, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
  const fullOut = el => exit(el, { opacity: 0 }, { duration: 150, easing: "ease-in" });

  /* ---- Pages and panes ---- */
  const setPage = dir => { pageDir = dir; };
  const takePage = () => { const d = pageDir; pageDir = null; return d; };
  const pageIn = (el, dir) => settle(el, [{ opacity: 0, transform: `translateX(${(dir || 0) * 20}px)` }, { opacity: 1, transform: "none" }], { duration: 240, easing: EASE });
  const paneIn = el => settle(el, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: "ease-out" });
  const expand = el => {
    if (!el || off()) return;
    el.style.overflow = "hidden";
    const a = settle(el, [{ height: "0px", opacity: 0 }, { height: el.scrollHeight + "px", opacity: 1 }], { duration: 240, easing: EASE });
    if (a) a.finished.then(() => { el.style.overflow = ""; el.style.height = ""; }, () => {});
  };
  const homeIn = root => {
    if (!root || off()) return;
    const title = root.querySelector(".title");
    if (title && !title.dataset.split) {
      title.dataset.split = "1";
      title.innerHTML = Array.from(title.textContent).map(c => `<span class="ch">${esc(c)}</span>`).join("");
    }
    root.querySelectorAll(".title .ch").forEach((ch, i) =>
      settle(ch, [{ opacity: 0, transform: "translateY(22px)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: i * 34, easing: "cubic-bezier(.16,1,.3,1)" }));
    root.querySelectorAll(".searchpill, .qbtn, .today").forEach((row, i) =>
      settle(row, [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 460, delay: 140 + i * 50, easing: "ease-out" }));
  };

  /* ---- One highlight that slides to the active item ---- */
  const marks = {};
  const mark = (key, hostEl, target, cls, instant) => {
    if (!hostEl) return;
    let el = hostEl.querySelector("." + cls);
    if (!el) {
      el = document.createElement("i");
      el.className = cls;
      el.setAttribute("aria-hidden", "true");
      hostEl.prepend(el);
    }
    const prev = marks[key];
    const to = target && target.offsetParent !== null
      ? { x: target.offsetLeft, y: target.offsetTop, w: target.offsetWidth, h: target.offsetHeight } : null;
    if (!to) { marks[key] = null; el.style.opacity = "0"; return; }
    el.style.left = to.x + "px"; el.style.top = to.y + "px";
    el.style.width = to.w + "px"; el.style.height = to.h + "px";
    el.style.opacity = "1";
    marks[key] = to;
    if (!prev || off() || instant) return;
    settle(el, [
      { transform: `translate(${prev.x - to.x}px, ${prev.y - to.y}px)`, width: prev.w + "px", height: prev.h + "px" },
      { transform: "translate(0, 0)", width: to.w + "px", height: to.h + "px" }
    ], { duration: 220, easing: EASE });
  };
  const unmark = key => { marks[key] = null; };

  /* ---- Small interactions ---- */
  const pop = el => settle(el, [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "scale(1)" }], { duration: 320, easing: SPRING });
  const nudge = el => settle(el, [{ transform: "scale(.9)" }, { transform: "scale(1)" }], { duration: 280, easing: SPRING });
  const spin = el => settle(el, [{ transform: "rotate(0)" }, { transform: "rotate(360deg)" }], { duration: 520, easing: "ease-out" });
  const slide = (el, dir) => settle(el, [{ opacity: 0, transform: `translateX(${dir * 22}px)` }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" });
  const tabIn = el => settle(el, [{ opacity: 0, transform: "translateX(-24px)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: "ease-out" });
  const count = (el, to, suffix = "", from) => {
    if (!el) return;
    const start = from === undefined || from === null ? parseFloat(el.dataset.v) : from;
    el.dataset.v = to;
    if (off() || isNaN(start) || start === to) { el.textContent = to + suffix; return; }
    const t0 = performance.now(), dur = 280;
    const step = now => {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(start + (to - start) * e) + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  /* ---- Load bar ---- */
  const load = el => {
    if (!el || off()) return;
    settle(el, [{ width: "0%", opacity: 1 }, { width: "100%", opacity: 1 }], { duration: 420, easing: "ease-out" });
    settle(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 140, delay: 380, easing: "linear" });
  };
  const setProgress = (el, value, done) => {
    if (!el) return;
    if (!done) { el.style.opacity = "1"; el.style.width = Math.max(3, value) + "%"; return; }
    const a = settle(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease-out" });
    if (a) a.finished.then(() => { el.style.width = "0%"; }, () => {});
    else el.style.width = "0%";
  };

  /* ---- Press feedback on every button ---- */
  let held = null;
  const pressable = "button, [role='button'], .tab";
  document.addEventListener("pointerdown", e => {
    if (off() || e.button !== 0) return;
    const t = e.target.closest && e.target.closest(pressable);
    if (!t || t.disabled) return;
    held = t;
    settle(t, [{ transform: "scale(1)" }, { transform: "scale(.96)" }], { duration: 110, easing: "ease-out", fill: "forwards" });
  }, true);
  const letGo = () => {
    if (!held) return;
    const t = held;
    held = null;
    if (!t.isConnected) return;
    t.getAnimations().forEach(a => a.cancel());
    settle(t, [{ transform: "scale(.96)" }, { transform: "scale(1)" }], { duration: 300, easing: SPRING });
  };
  document.addEventListener("pointerup", letGo, true);
  document.addEventListener("pointercancel", letGo, true);
  window.addEventListener("blur", letGo);

  const halt = el => { if (el && el.getAnimations) el.getAnimations().forEach(a => a.cancel()); };
  const stopAll = () => {
    Array.from(live).forEach(a => a.cancel());
    live.clear();
    held = null;
    const f = fx();
    if (f) f.textContent = "";
  };
  const onSystem = e => { if (e.matches) stopAll(); };
  if (mq.addEventListener) mq.addEventListener("change", onSystem);
  else if (mq.addListener) mq.addListener(onSystem);

  return {
    off, halt, stopAll,
    setReduce: v => { reduce = !!v; if (reduce) stopAll(); },
    setPopups: v => { popups = v; },
    setQuiet: v => { quiet = !!v; },
    setTrigger: el => { trigger = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null; },
    takeTrigger: () => { const t = trigger; trigger = null; return t; },
    setPage, takePage, pageIn, paneIn, expand, homeIn,
    popIn, popOut, modalIn, modalOut, dropIn, dropOut, ghostOut,
    toastIn, toastOut, bannerIn, bannerOut, panelIn, panelOut, sheetIn, sheetOut, fullIn, fullOut,
    mark, unmark, pop, nudge, spin, slide, tabIn, count, load, setProgress
  };
})();

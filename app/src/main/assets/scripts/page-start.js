(() => {
  "use strict";
  /* Runs in every web page as soon as its document exists. It adds no visible behaviour to the
     page: it reports the page's icon, hands downloads to the application, sends the privacy
     signal, blocks requests that scripts make to known trackers, and provides the page tools. */
  const cfg = window.__browserConfig || {};
  try { delete window.__browserConfig; } catch (e) { window.__browserConfig = undefined; }
  if (!/^https?:$/.test(location.protocol)) return;

  /* ------------------------------ Channel to the application ------------------------------ */
  /* A hidden frame is pointed at browser-host://<command>?<parameters>. The application cancels
     that navigation and reads it as a message, so nothing is added to this page's window. */
  let frame = null, msgSeq = 0;
  const outbox = [];
  let sending = false;
  function post(cmd, params) {
    /* Every message carries a number, so the application can drop one it has already seen. */
    params.mid = ++msgSeq;
    const q = Object.keys(params).map(k => k + "=" + encodeURIComponent(params[k] == null ? "" : params[k])).join("&");
    outbox.push("browser-host://" + cmd + "?" + q);
    if (!sending) { sending = true; sendNext(); }
  }
  function sendNext() {
    const url = outbox.shift();
    if (url === undefined) { sending = false; return; }
    try {
      const parent = document.documentElement || document.body;
      if (!parent) { location.href = url; sending = false; return; }
      if (!frame || !frame.isConnected) {
        frame = document.createElement("iframe");
        frame.style.display = "none";
        frame.setAttribute("aria-hidden", "true");
        parent.appendChild(frame);
      }
      frame.src = url;
    } catch (e) { /* the page cannot reach the application; the page goes on unchanged */ }
    /* One address at a time: a second one set straight away would replace the first before the
       application has read it, and that message would be lost. */
    setTimeout(sendNext, 40);
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ------------------------------ Privacy signal ------------------------------ */
  try {
    Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => !!cfg.gpc, configurable: true });
  } catch (e) { /* not supported here */ }

  /* ------------------------------ Downloads and links ------------------------------ */
  const DL = new Set((cfg.downloadExtensions || []).map(x => String(x).toLowerCase()));
  const extOf = url => { const m = /\.([a-z0-9]{1,6})$/i.exec(String(url).split(/[?#]/)[0]); return m ? m[1].toLowerCase() : ""; };
  async function saveBlob(url, name) {
    try {
      const blob = await (await fetch(url)).blob();
      if (blob.size > 24 * 1024 * 1024) { post("download", { u: url, name }); return; }
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      const b64 = btoa(bin);
      const size = 400000, n = Math.max(1, Math.ceil(b64.length / size));
      for (let i = 0; i < n; i++) {
        post("blob", { name: name || "download", mime: blob.type || "application/octet-stream", seq: i, of: n, data: b64.slice(i * size, (i + 1) * size) });
        await sleep(20);
      }
    } catch (e) { post("download", { u: url, name }); }
  }
  document.addEventListener("click", e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    const href = a.href;
    if (!href || href.startsWith("javascript:")) return;
    const name = a.getAttribute("download");
    if (href.startsWith("blob:") || href.startsWith("data:")) {
      e.preventDefault(); e.stopPropagation();
      saveBlob(href, name || "download");
    } else if (name !== null || DL.has(extOf(href))) {
      e.preventDefault(); e.stopPropagation();
      post("download", { u: href, name: name || "" });
    } else if (cfg.httpsOnly && href.startsWith("http://")) {
      /* HTTPS-Only Mode: the application tries the secure address and falls back if there is none. */
      e.preventDefault(); e.stopPropagation();
      post("upgrade", { u: href });
    }
  }, true);

  /* ------------------------------ Site icon ------------------------------ */
  function reportIcon() {
    const link = document.querySelector('link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
    if (link && link.href) post("icon", { u: link.href });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", reportIcon);
  else reportIcon();

  /* ------------------------------ Tracking protection ------------------------------ */
  /* Requests that scripts make are checked here: fetch, XMLHttpRequest, sendBeacon and the
     address of a script, image or frame that a script creates. Resources written directly in the
     page's own HTML are fetched by the engine and cannot be stopped from inside the page. */
  const TRACKERS = [
    "google-analytics.com", "googletagmanager.com", "doubleclick.net", "googlesyndication.com",
    "googleadservices.com", "google-analytics.com", "facebook.net", "connect.facebook.net", "ads-twitter.com",
    "analytics.twitter.com", "linkedin.com", "ads.linkedin.com", "amazon-adsystem.com", "adnxs.com",
    "rubiconproject.com", "pubmatic.com", "openx.net", "criteo.com", "criteo.net", "taboola.com",
    "outbrain.com", "hotjar.com", "mouseflow.com", "fullstory.com", "mixpanel.com", "segment.io",
    "segment.com", "amplitude.com", "nr-data.net", "scorecardresearch.com", "quantserve.com", "moatads.com",
    "adsrvr.org", "casalemedia.com", "indexexchange.com", "sharethrough.com", "3lift.com", "yieldmo.com",
    "teads.tv", "bat.bing.com", "clarity.ms", "mc.yandex.ru", "vk.com", "analytics.tiktok.com", "tr.snapchat.com",
    "ct.pinterest.com", "redditstatic.com", "hs-analytics.net", "hs-scripts.com", "marketo.net", "pardot.com",
    "optimizely.com", "vwo.com", "crazyegg.com", "clicktale.net", "luckyorange.com", "inspectlet.com",
    "logrocket.com", "heapanalytics.com", "chartbeat.com", "parse.ly", "statcounter.com", "histats.com",
    "clicky.com", "gaug.es", "woopra.com", "intercom.io", "drift.com", "olark.com", "tawk.to", "livechatinc.com"
  ];
  const isTracker = host => TRACKERS.some(d => host === d || host.endsWith("." + d));
  const siteOf = host => {
    const p = String(host).toLowerCase().split(".");
    if (p.length < 3) return p.join(".");
    return /^(co|com|org|net|gov|edu|ac)\.[a-z]{2}$/.test(p.slice(-2).join(".")) ? p.slice(-3).join(".") : p.slice(-2).join(".");
  };
  const pageSite = siteOf(location.hostname);
  const level = cfg.level || "standard";
  let blocked = 0, reportTimer = 0;
  const deny = () => { blocked++; clearTimeout(reportTimer); reportTimer = setTimeout(() => post("blocked", { n: blocked }), 400); };
  function blockedFor(url, kind) {
    let host;
    try { host = new URL(url, location.href).hostname; } catch (e) { return false; }
    if (!host) return false;
    if (isTracker(host.toLowerCase())) return true;
    const other = siteOf(host) !== pageSite;
    if (level === "strict") return other;
    if (level === "custom") return other && kind === "frame";
    return false;
  }
  const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
  try {
    const hook = (proto, prop, kind) => {
      const d = Object.getOwnPropertyDescriptor(proto, prop);
      if (!d || !d.set || !d.get) return;
      Object.defineProperty(proto, prop, {
        configurable: true, enumerable: d.enumerable,
        get() { return d.get.call(this); },
        set(v) { if (typeof v === "string" && blockedFor(v, kind)) { deny(); return; } d.set.call(this, v); }
      });
    };
    [["HTMLScriptElement", "src", ""], ["HTMLImageElement", "src", ""], ["HTMLIFrameElement", "src", "frame"],
     ["HTMLSourceElement", "src", ""], ["HTMLMediaElement", "src", ""], ["HTMLEmbedElement", "src", ""],
     ["HTMLTrackElement", "src", ""], ["HTMLInputElement", "src", ""], ["HTMLObjectElement", "data", "frame"],
     ["HTMLLinkElement", "href", ""]].forEach(([c, p, k]) => { if (window[c]) hook(window[c].prototype, p, k); });
    const setAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      const tag = this.localName;
      if (typeof value === "string" && ((name === "src" && tag !== "source") || (name === "href" && tag === "link") || (name === "data" && tag === "object"))
          && blockedFor(value, tag === "iframe" || tag === "object" ? "frame" : "")) { deny(); return; }
      return setAttribute.call(this, name, value);
    };
    const nativeFetch = window.fetch;
    if (nativeFetch) {
      window.fetch = function (input, init) {
        const url = typeof input === "string" ? input : input && input.url ? input.url : String(input);
        if (blockedFor(url, "")) { deny(); return Promise.reject(new TypeError("Blocked by tracking protection")); }
        return nativeFetch.call(this, input, init);
      };
    }
    const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      if (typeof url === "string" && blockedFor(url, "")) { deny(); this.__blocked = true; }
      return open.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      if (this.__blocked) { try { this.abort(); } catch (e) { /* nothing to abort */ } return; }
      return send.apply(this, arguments);
    };
    if (navigator.sendBeacon) {
      const beacon = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = (url, data) => { if (blockedFor(String(url), "")) { deny(); return false; } return beacon(url, data); };
    }
  } catch (e) { /* the page keeps its own functions */ }

  /* ------------------------------ Page tools ------------------------------ */
  let runSeq = 0;
  function sendTool(tool, data) {
    const text = JSON.stringify(data);
    const size = 20000, n = Math.max(1, Math.ceil(text.length / size)), run = ++runSeq;
    let i = 0;
    const next = () => {
      if (i >= n) return;
      post("tool", { tool, run, seq: i, of: n, data: text.slice(i * size, (i + 1) * size) });
      i++;
      setTimeout(next, 15);
    };
    next();
  }
  const fileName = url => { try { const p = new URL(url, location.href).pathname; return decodeURIComponent(p.substring(p.lastIndexOf("/") + 1)) || "image"; } catch (e) { return "image"; } };
  function toMarkdown() {
    const skip = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "TEMPLATE", "IFRAME", "CANVAS"]);
    const block = /^(P|DIV|SECTION|ARTICLE|HEADER|FOOTER|MAIN|ASIDE|UL|OL|TABLE|TR|BLOCKQUOTE|PRE|H1|H2|H3|H4|H5|H6)$/;
    const out = [];
    const walk = node => {
      if (node.nodeType === 3) { out.push(node.nodeValue.replace(/\s+/g, " ")); return; }
      if (node.nodeType !== 1 || skip.has(node.tagName)) return;
      const tag = node.tagName;
      if (tag === "BR") { out.push("\n"); return; }
      if (block.test(tag)) out.push("\n\n");
      if (/^H[1-6]$/.test(tag)) out.push("#".repeat(Number(tag[1])) + " ");
      if (tag === "LI") out.push("- ");
      if (tag === "PRE") { out.push("```\n" + node.textContent + "\n```\n\n"); return; }
      if (tag === "A" && node.getAttribute("href")) {
        out.push("[");
        node.childNodes.forEach(walk);
        out.push("](" + new URL(node.getAttribute("href"), location.href).href + ")");
        return;
      }
      if (tag === "IMG") { const alt = node.getAttribute("alt"); if (alt) out.push("![" + alt + "]"); return; }
      node.childNodes.forEach(walk);
      if (block.test(tag)) out.push("\n\n");
    };
    if (document.body) walk(document.body);
    return out.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  const parseColor = css => {
    const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/.exec(css || "");
    if (!m) return null;
    const r = Math.round(+m[1]), g = Math.round(+m[2]), b = Math.round(+m[3]);
    const hex = "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
    const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn;
    let h = 0, s = 0;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      const R = r / 255, G = g / 255, B = b / 255;
      h = mx === R ? (G - B) / d + (G < B ? 6 : 0) : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
      h *= 60;
    }
    return { hex, rgb: `rgb(${r}, ${g}, ${b})`, hsl: `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)` };
  };
  const nameOf = el => el.localName + (el.id ? "#" + el.id : "") +
    (el.classList.length ? "." + Array.from(el.classList).slice(0, 3).join(".") : "");
  /* The application asks for the picker to be closed (the Back button) through this. */
  let cancelPick = null;
  function pick(mode) {
    const layer = document.createElement("div");
    layer.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;";
    const shadow = layer.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>
      .box{position:fixed;border:2px solid #fff;box-shadow:0 0 0 1px #000,0 0 0 3px rgba(0,0,0,.35);border-radius:2px}
      .tip{position:fixed;max-width:320px;padding:6px 8px;background:#1b1a19;color:#f4f0eb;border:1px solid #413d39;border-radius:7px;font:12px/1.4 system-ui,sans-serif;white-space:pre-wrap}
    </style><div class="box"></div><div class="tip"></div>`;
    const box = shadow.querySelector(".box"), tip = shadow.querySelector(".tip");
    const root = document.documentElement;
    (root || document.body).appendChild(layer);
    const oldTouch = root.style.touchAction, oldOverscroll = root.style.overscrollBehavior;
    /* A finger that moves highlights instead of scrolling the page. */
    root.style.touchAction = "none";
    root.style.overscrollBehavior = "none";
    root.style.cursor = "crosshair";
    let last = null;
    const describe = (el, cs) => {
      if (mode === "color") {
        const bg = cs.backgroundColor, useBg = bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg);
        return (useBg ? bg : cs.color) + "\n" + nameOf(el);
      }
      if (mode === "font") return nameOf(el) + "\n" + cs.fontFamily.split(",")[0].replace(/"/g, "") + " · " + cs.fontSize + " · " + cs.fontWeight;
      const r = el.getBoundingClientRect();
      return nameOf(el) + "\n" + Math.round(r.width) + " × " + Math.round(r.height);
    };
    const onMove = e => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (el && el !== last) {
        last = el;
        const cs = getComputedStyle(el), r = el.getBoundingClientRect();
        box.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
        tip.textContent = describe(el, cs);
      }
      /* With a finger the tip sits above it, where it can be read. */
      const above = e.pointerType === "touch";
      tip.style.left = Math.max(4, Math.min(innerWidth - 330, e.clientX + 14)) + "px";
      tip.style.top = Math.max(4, Math.min(innerHeight - 70, above ? e.clientY - 64 : e.clientY + 14)) + "px";
    };
    /* After a pick the result itself ends the picker in the application; only a cancel says so. */
    const cleanup = cancelled => {
      if (!cancelPick) return;
      cancelPick = null;
      layer.remove();
      root.style.cursor = "";
      root.style.touchAction = oldTouch;
      root.style.overscrollBehavior = oldOverscroll;
      removeEventListener("pointermove", onMove, true);
      removeEventListener("click", onClick, true);
      removeEventListener("keydown", onKey, true);
      if (cancelled) post("pick", { on: 0 });
    };
    const onClick = e => {
      e.preventDefault(); e.stopPropagation();
      const el = document.elementFromPoint(e.clientX, e.clientY) || last || document.body;
      cleanup(false);
      if (!el) return;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (mode === "color") {
        const bg = cs.backgroundColor, useBg = bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg);
        const c = parseColor(useBg ? bg : cs.color) || { hex: "#000000", rgb: "rgb(0, 0, 0)", hsl: "hsl(0, 0%, 0%)" };
        sendTool("color", { ...c, tag: nameOf(el), prop: useBg ? "background-color" : "color" });
      } else if (mode === "font") {
        const stack = cs.fontFamily.split(",").map(s => s.trim().replace(/^['"]|['"]$/g, ""));
        let rendered = stack[0];
        for (const f of stack) { try { if (document.fonts.check('16px "' + f + '"')) { rendered = f; break; } } catch (err) { break; } }
        sendTool("font", { tag: nameOf(el), declared: cs.fontFamily, rendered, size: cs.fontSize, weight: cs.fontWeight,
          lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing, color: cs.color });
      } else {
        const props = ["display", "position", "width", "height", "margin", "padding", "border", "background-color", "color",
          "font-family", "font-size", "font-weight", "line-height", "text-align", "z-index", "overflow", "border-radius", "opacity"];
        const css = props.map(p => p + ": " + cs.getPropertyValue(p) + ";").join("\n");
        const html = el.outerHTML.length > 6000 ? el.outerHTML.slice(0, 6000) + "\n…" : el.outerHTML;
        sendTool("element", { tag: nameOf(el), size: Math.round(r.width) + " × " + Math.round(r.height), position: cs.position, html, css });
      }
    };
    const onKey = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cleanup(true); } };
    cancelPick = () => cleanup(true);
    post("pick", { on: 1 });
    addEventListener("pointermove", onMove, true);
    addEventListener("click", onClick, true);
    addEventListener("keydown", onKey, true);
  }
  function collectAssets() {
    const out = [], seen = new Set();
    const add = (type, url, name, size) => {
      if (!url || seen.has(url) || out.length >= 300) return;
      seen.add(url);
      out.push({ type, url, name: name || fileName(url), size: size || "" });
    };
    document.querySelectorAll("img").forEach(img => {
      const src = img.currentSrc || img.src;
      if (src) add("image", src, "", img.naturalWidth ? img.naturalWidth + " × " + img.naturalHeight : "");
    });
    document.querySelectorAll("picture source[srcset]").forEach(s => {
      const first = (s.getAttribute("srcset") || "").trim().split(/\s+/)[0];
      if (first) add("image", new URL(first, location.href).href, "");
    });
    const all = document.querySelectorAll("body *");
    for (let i = 0; i < all.length && out.length < 300; i++) {
      const bg = getComputedStyle(all[i]).backgroundImage;
      if (!bg || bg === "none") continue;
      const m = /url\((['"]?)(.*?)\1\)/.exec(bg);
      if (m && m[2] && !m[2].startsWith("data:")) add("background", new URL(m[2], location.href).href, "");
    }
    return { assets: out };
  }
  function runTool(name) {
    if (name === "text") {
      const text = toMarkdown();
      sendTool("text", { title: document.title, url: location.href, words: text ? text.split(/\s+/).length : 0, text });
    } else if (name === "shot") {
      const de = document.documentElement;
      sendTool("shot", { w: Math.max(de.scrollWidth, document.body ? document.body.scrollWidth : 0), h: Math.max(de.scrollHeight, document.body ? document.body.scrollHeight : 0),
        vw: innerWidth, vh: innerHeight, y: scrollY });
    } else if (name === "asset") {
      sendTool("asset", collectAssets());
    } else if (name === "color" || name === "font" || name === "element") {
      pick(name);
    }
  }
  try {
    Object.defineProperty(window, "__browserToolCancel", {
      value: () => { if (cancelPick) cancelPick(); },
      configurable: true, enumerable: false, writable: false
    });
  } catch (e) { /* nothing to cancel */ }
  try {
    Object.defineProperty(window, "__browserTool", {
      value: name => { try { runTool(name); } catch (e) { /* the tool fails quietly */ } },
      configurable: true, enumerable: false, writable: false
    });
  } catch (e) { /* tools are unavailable on this page */ }
})();

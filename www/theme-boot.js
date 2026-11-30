"use strict";
/* HomeDrop themes: the engine. Runs in <head> so the right colours show before the first paint.
   A theme = colours for the night look and the day look (page + three panel roles: main, alt, hero), plus two
   typefaces and an optional text colour. Same colour themes and structure as Rhino Studio.
   Day or night is kept per browser (hd.look). The theme itself is kept on the server (store "theme") so every
   screen, including the TV, shows the same one; a copy is cached here so it paints before the server answers. */
(function () {
  const ROLE = (bg, text, border, button, onButton, accent, onAccent) => ({ bg, text, border, button, onButton, accent, onAccent });
  /* The look HomeDrop always had, as a theme */
  const ORIGINAL = {
    night: { page: "#121212",
      main: { ...ROLE("#1d1d1b", "#f1eadb", "#f1eadb", "#e8531f", "#1b1b1b", "#e4a83a", "#1b1b1b"), shadow: "#e8531f" },
      alt: ROLE("#a9bf8e", "#1b1b1b", "#f1eadb", "#e8531f", "#1b1b1b", "#e4a83a", "#1b1b1b"),
      hero: ROLE("#1f5f6b", "#f4ecd8", "#f1eadb", "#e8531f", "#1b1b1b", "#e4a83a", "#1b1b1b") },
    day: { page: "#efe6d2",
      main: ROLE("#f8f2e4", "#1b1b1b", "#1b1b1b", "#e8531f", "#1b1b1b", "#e4a83a", "#1b1b1b"),
      alt: ROLE("#a9bf8e", "#1b1b1b", "#1b1b1b", "#e8531f", "#1b1b1b", "#e4a83a", "#1b1b1b"),
      hero: ROLE("#1f5f6b", "#f4ecd8", "#1b1b1b", "#e8531f", "#1b1b1b", "#e4a83a", "#1b1b1b") },
  };
  /* Typefaces (same list as Rhino Studio). titleOnly = poster faces: fine for titles, hard work in paragraphs. */
  const sans = (f) => `'${f}', system-ui, sans-serif`, serif = (f) => `'${f}', Georgia, serif`;
  const FONTS = [
    { id: "default", label: "HomeDrop's own", title: `"Bebas Neue","Oswald","Roboto Condensed","Arial Narrow Bold","Arial Narrow",Impact,sans-serif`, text: `"Helvetica Neue",Helvetica,Arial,system-ui,sans-serif` },
    { id: "atkinson", label: "Atkinson Hyperlegible: made to be easy to read", stack: sans("Atkinson Hyperlegible") },
    { id: "bitter", label: "Bitter: sturdy slab serif", stack: serif("Bitter Variable") },
    { id: "comfortaa", label: "Comfortaa: soft and round", stack: sans("Comfortaa Variable") },
    { id: "ibm-plex-sans", label: "IBM Plex Sans: engineered and neutral", stack: sans("IBM Plex Sans Variable") },
    { id: "inter", label: "Inter: clean screen sans", stack: sans("Inter Variable") },
    { id: "jetbrains", label: "JetBrains Mono: terminal", stack: `'JetBrains Mono', ui-monospace, monospace` },
    { id: "lexend", label: "Lexend: open and wide", stack: sans("Lexend Variable") },
    { id: "source-serif", label: "Source Serif 4: bookish serif", stack: serif("Source Serif 4 Variable") },
    { id: "space-grotesk", label: "Space Grotesk: quirky retro-tech", stack: sans("Space Grotesk Variable") },
    { id: "abril", label: "Abril Fatface: heavy poster serif", stack: serif("Abril Fatface"), titleOnly: true },
    { id: "anton", label: "Anton: tall poster type", stack: sans("Anton"), titleOnly: true },
    { id: "bebas", label: "Bebas Neue: all capitals", stack: sans("Bebas Neue"), titleOnly: true },
    { id: "fraunces", label: "Fraunces: old-style 70s serif", stack: serif("Fraunces Variable"), titleOnly: true },
    { id: "orbitron", label: "Orbitron: sci-fi", stack: sans("Orbitron Variable"), titleOnly: true },
    { id: "oswald", label: "Oswald: narrow and strong", stack: sans("Oswald Variable"), titleOnly: true },
    { id: "righteous", label: "Righteous: groovy deco", stack: sans("Righteous"), titleOnly: true },
  ];
  /* fonts you add yourself (a .woff2/.woff/.ttf/.otf kept in Files). The family name is made up by us from the id, so a font file can never put anything into the CSS. */
  const FONT_FILE = /\.(woff2?|ttf|otf)$/i, CF_ID = /^cf-[a-z0-9]{4,12}$/;
  const customOf = (theme) => (theme && theme.customFonts) || [];
  const customFace = (cf) => ({ id: cf.id, label: cf.name + " (yours)", stack: `'HD ${cf.id}', system-ui, sans-serif`, custom: true, file: cf.file });
  const fontOf = (id, theme) => { const cf = customOf(theme).find((c) => c.id === id); return cf ? customFace(cf) : (FONTS.find((f) => f.id === id) || FONTS[0]); };
  const SAFE_FILE = (n) => typeof n === "string" && n.length <= 220 && !/[\/\\\n]/.test(n) && n[0] !== "." && FONT_FILE.test(n);
  const HEX = /^#[0-9a-f]{6}$/i;
  const FITS = ["cover", "contain", "stretch", "actual", "tile"];
  const VIDEO = /\.(mp4|m4v|mov|webm|ogv)$/i;
  const isVideo = (n) => typeof n === "string" && VIDEO.test(n);
  const inFrame = window.self !== window.top;   // the Project Map inside HomeDrop keeps its own plain background
  const isHex = (v) => typeof v === "string" && HEX.test(v);

  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* private mode */ } };

  /* a theme as kept on the server / cache: { active, colors:{night,day}, fonts:{title,text}, font:{night,day}, library } */
  function clean(t) {
    t = t && typeof t === "object" ? t : {};
    const col = (c, fallback) => {
      const out = JSON.parse(JSON.stringify(fallback));
      if (!c || typeof c !== "object") return out;
      if (isHex(c.page)) out.page = c.page;
      for (const r of ["main", "alt", "hero"]) for (const k of Object.keys(out[r])) if (c[r] && isHex(c[r][k])) out[r][k] = c[r][k];
      if (c.main && !isHex(c.main.shadow)) delete out.main.shadow;   // only HomeDrop's own night look has an orange shadow
      return out;
    };
    const custom = (Array.isArray(t.customFonts) ? t.customFonts : []).filter((c) => c && CF_ID.test(c.id) && SAFE_FILE(c.file)).slice(0, 12)
      .map((c) => ({ id: c.id, name: String(c.name || "My font").replace(/\s+/g, " ").trim().slice(0, 40) || "My font", file: c.file }));
    const okFont = (id, titleToo) => FONTS.some((x) => x.id === id && (titleToo || !x.titleOnly)) || custom.some((x) => x.id === id);
    const c = t.colors || {};
    const f = t.fonts || {};
    const ft = t.font || {};
    return {
      active: typeof t.active === "string" ? t.active.slice(0, 40) : null,
      colors: { night: col(c.night, ORIGINAL.night), day: col(c.day, ORIGINAL.day) },
      fonts: { title: okFont(f.title, true) ? f.title : "default", text: okFont(f.text, false) ? f.text : "default" },
      customFonts: custom,
      font: { night: isHex(ft.night) ? ft.night : null, day: isHex(ft.day) ? ft.day : null },
      bg: cleanBg(t.bg),
      radius: cleanRadius(t.radius),
      library: t.library && typeof t.library === "object" ? t.library : {},
    };
  }
  /* background picture (a file in HomeDrop's Files), how it is shown, and how see-through the panels are */
  function cleanBg(b) {
    b = b && typeof b === "object" ? b : {};
    const file = typeof b.file === "string" && b.file.length <= 220 && !/[\/\\\n]/.test(b.file) && b.file[0] !== "." ? b.file : null;
    const op = Math.round(Number(b.opacity));
    return { file, fit: FITS.includes(b.fit) ? b.fit : "cover", opacity: op >= 30 && op <= 100 ? op : 100 };
  }
  /* how round the corners of panels are, in pixels (0 = square, HomeDrop's own look) */
  function cleanRadius(r) { r = Math.round(Number(r)); return r >= 0 && r <= 32 ? r : 0; }
  const ORIGINAL_THEME = () => clean({ active: null });

  const mq = matchMedia("(prefers-color-scheme: dark)");
  const getPref = () => { const v = lsGet("hd.look"); return v === "dark" || v === "light" ? v : "system"; };
  const lookOf = (pref) => (pref === "dark" || (pref === "system" && mq.matches) ? "night" : "day");

  /* CSS variables for one look */
  function vars(theme, look) {
    const c = theme.colors[look], m = c.main, ink = theme.font[look] || m.text;
    const v = {
      "--paper": c.page, "--card": m.bg, "--ink": ink, "--line": m.border, "--shadow": m.shadow || m.border,
      "--acc": m.button, "--on-acc": m.onButton, "--mustard": m.accent, "--on-mus": m.onAccent,
      "--sage": c.alt.bg, "--on-sage": c.alt.text, "--teal": c.hero.bg, "--on-teal": c.hero.text, "--on-tile": c.alt.text,
      "--mute": `color-mix(in srgb, ${ink} 62%, ${m.bg})`, "--bad": look === "night" ? "#f2766d" : "#b3261e",
    };
    if (!inFrame && theme.bg.opacity < 100) for (const k of [["--card", m.bg], ["--sage", c.alt.bg], ["--teal", c.hero.bg], ["--mustard", m.accent]]) v[k[0]] = `color-mix(in srgb, ${k[1]} ${theme.bg.opacity}%, transparent)`;
    v["--r"] = theme.radius + "px";
    const t = fontOf(theme.fonts.title, theme), x = fontOf(theme.fonts.text, theme);
    if (theme.fonts.title !== "default") v["--disp"] = t.stack;
    if (theme.fonts.text !== "default") v["--body"] = x.stack;
    return v;
  }
  const ALL = ["--paper", "--card", "--ink", "--line", "--shadow", "--acc", "--on-acc", "--mustard", "--on-mus", "--sage", "--on-sage", "--teal", "--on-teal", "--on-tile", "--mute", "--bad", "--disp", "--body", "--r", "--bgimg", "--bgsize", "--bgrep", "--bgpos"];
  const FITCSS = { cover: ["cover", "no-repeat", "center"], contain: ["contain", "no-repeat", "center"], stretch: ["100% 100%", "no-repeat", "center"], actual: ["auto", "no-repeat", "center"], tile: ["auto", "repeat", "top left"] };

  /* a video background: a muted looping <video> fixed behind everything (needs <body>, so it waits for it) */
  const VFIT = { cover: "cover", contain: "contain", stretch: "fill", actual: "none", tile: "cover" };
  function videoBg(bg) {
    const go = () => {
      let v = document.getElementById("bgvideo");
      if (!bg) { if (v) { v.pause(); v.remove(); } return; }
      if (!v) {
        v = document.createElement("video"); v.id = "bgvideo"; v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute("aria-hidden", "true"); v.disablePictureInPicture = true;
        document.body.prepend(v);
      }
      const src = `files/${encodeURIComponent(bg.file)}`;
      if (v.getAttribute("data-file") !== bg.file) { v.setAttribute("data-file", bg.file); v.src = src; }
      v.style.objectFit = VFIT[bg.fit] || "cover";
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) v.pause(); else v.play().catch(() => {});
    };
    if (document.body) go(); else document.addEventListener("DOMContentLoaded", go, { once: true });
  }

  /* @font-face rules for the fonts you added; absolute /files/ so they also work inside the Project Map frame */
  function loadFonts(theme) {
    let st = document.getElementById("hd-custom-fonts");
    const css = customOf(theme).map((c) => `@font-face{font-family:'HD ${c.id}';src:url("/files/${encodeURIComponent(c.file)}");font-display:swap}`).join("\n");
    if (!css) { if (st) st.remove(); return; }
    if (!st) { st = document.createElement("style"); st.id = "hd-custom-fonts"; document.head.appendChild(st); }
    if (st.textContent !== css) st.textContent = css;
  }
  let showing = null;
  function apply(theme) {
    showing = theme;
    loadFonts(theme);
    const look = lookOf(getPref()), root = document.documentElement, v = vars(theme, look);
    ALL.forEach((k) => (k in v ? root.style.setProperty(k, v[k]) : root.style.removeProperty(k)));
    const bg = theme.bg;
    if (bg.file && !inFrame) {
      const f = FITCSS[bg.fit], vid = isVideo(bg.file);
      if (vid) root.style.setProperty("--bgimg", "none");
      else root.style.setProperty("--bgimg", `url("files/${encodeURIComponent(bg.file)}")`);
      root.style.setProperty("--bgsize", f[0]); root.style.setProperty("--bgrep", f[1]); root.style.setProperty("--bgpos", f[2]);
      root.classList.add("has-bg"); root.classList.toggle("has-vbg", vid);
      videoBg(vid ? bg : null);
    } else { root.classList.remove("has-bg", "has-vbg"); videoBg(null); }
    root.dataset.look = look;
    root.style.colorScheme = look === "night" ? "dark" : "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme.colors[look].page);
  }
  function setPref(p) { lsSet("hd.look", p === "system" ? null : p); if (showing) apply(showing); }
  mq.addEventListener && mq.addEventListener("change", () => { if (showing) apply(showing); });

  /* luminance and contrast, for the text colour warning */
  const lum = (h) => { const n = parseInt(h.slice(1), 16), f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  /* "Every screen" or "This device only": a setting (theme, view) can be the household's, kept on the server, or this
     browser's own, kept here. The server copy is never touched by a device-only choice. */
  const scopeOf = (kind) => (lsGet("hd.scope." + kind) === "device" ? "device" : "all");
  const setScope = (kind, v) => lsSet("hd.scope." + kind, v === "device" ? "device" : null);
  const own = (kind) => { try { const raw = lsGet("hd.own." + kind); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } };
  const setOwn = (kind, obj) => lsSet("hd.own." + kind, obj == null ? null : JSON.stringify(obj));

  let cached = null;
  try { const raw = scopeOf("theme") === "device" ? lsGet("hd.own.theme") : lsGet("hd.theme"); if (raw) cached = clean(JSON.parse(raw)); } catch (e) { /* ignore */ }
  window.HDTheme = { FONT_FILE, SAFE_FILE, scopeOf, setScope, own, setOwn, cleanRadius, ORIGINAL, FONTS, FITS, cleanBg, isVideo, fontOf, clean, ORIGINAL_THEME, apply, setPref, getPref, lookOf, contrast, isHex, vars, current: () => showing, cache: (t) => lsSet("hd.theme", JSON.stringify(t)) };
  apply(cached || ORIGINAL_THEME());
})();

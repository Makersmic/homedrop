"use strict";
/* The Theme tab: day or night, the colour themes from Rhino Studio, text colour, typefaces, tweak/save/share.
   Day or night is per browser. The theme is kept on the server (store "theme") so every screen, including the TV, shows
   the same one. Choices preview live and only stick when you press Apply. Uses el/load/mutate from app.js. */
const TH = window.HDTheme;
const ORIG_NAME = "HomeDrop (original)";
const HT = { builtin: null, base: TH.current() ? TH.clean(JSON.parse(JSON.stringify(TH.current()))) : TH.ORIGINAL_THEME(), draft: null, msg: null, busy: false };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const copy = (o) => JSON.parse(JSON.stringify(o));
const dirty = () => HT.draft && !same(HT.draft, HT.base);
const FONT_EXT_TRIM = /\.(woff2?|ttf|otf)$/i;
const SWATCHES = ["#ffffff", "#f4efe2", "#ffe9a8", "#ffd0a6", "#ffc2dc", "#c8e6ff", "#c9f5d4", "#111214", "#1f3e53", "#2e4a2e", "#3a1f4a"];

const themeDevice = () => TH.scopeOf("theme") === "device";
async function themeLoad() {           // the theme this screen should use: the household's, or this device's own
  if (themeDevice()) { const o = TH.own("theme"); if (o) return TH.clean(o); }
  return TH.clean((await load("theme"))[0]);
}
async function themeSave(t) {          // keep a theme in the right place
  if (themeDevice()) TH.setOwn("theme", t); else await mutate("theme", () => [t]);
}
async function themeSync() {          // pull the household theme from the server
  try {
    const t = await themeLoad();
    if (!HT.draft || !dirty()) { HT.base = t; HT.draft = null; TH.apply(t); if (!themeDevice()) TH.cache(t); if (curTab === "theme") renderTheme(); }
    else HT.base = t;
  } catch { /* offline: keep what is showing */ }
}
async function themeBuiltin() {
  if (HT.builtin) return HT.builtin;
  try { HT.builtin = await (await fetch("themes.json")).json(); } catch { HT.builtin = {}; }
  return HT.builtin;
}
const lookNow = () => TH.lookOf(TH.getPref());
const colorsOf = (name) => {
  if (name === ORIG_NAME) return copy(TH.ORIGINAL);
  const s = HT.draft.library[name];
  if (s) return TH.clean({ colors: s.colors }).colors;
  return TH.clean({ colors: (HT.builtin || {})[name] }).colors;
};
const isOriginalColours = (c) => same(c, TH.ORIGINAL);
function labelNow() {
  const d = HT.draft || HT.base;
  if (d.active) return d.active;
  return isOriginalColours(d.colors) ? ORIG_NAME : "Your own colours (not saved as a theme)";
}
function preview(t) { HT.draft = TH.clean(t); TH.apply(HT.draft); refreshState(); }
function ensureDraft() { if (!HT.draft) HT.draft = copy(HT.base); return HT.draft; }
function say(text, bad) { HT.msg = { text, bad }; const m = $("#th-msg"); if (m) { m.textContent = text; m.className = "msg" + (bad ? " bad" : ""); m.hidden = false; } setTimeout(() => { if (HT.msg && HT.msg.text === text) { HT.msg = null; const x = $("#th-msg"); if (x) x.hidden = true; } }, 6000); }

function refreshState() {                // update the small live bits without rebuilding the page
  const d = HT.draft || HT.base, p = dirty();
  const u = $("#th-use"); if (u) u.textContent = "In use: " + labelNow();
  const a = $("#th-apply"), r = $("#th-revert"), n = $("#th-pending");
  if (a) a.disabled = !p || HT.busy; if (r) r.disabled = !p || HT.busy; if (n) n.hidden = !p;
  document.querySelectorAll("#t-theme .tcard").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.name === (d.active || (isOriginalColours(d.colors) ? ORIG_NAME : "")))));
  const save = $("#th-savebtn"); if (save) save.disabled = !($("#th-name") && $("#th-name").value.trim());
}

function pickTheme(name) {
  const d = copy(ensureDraft()), s = d.library[name];
  d.active = name === ORIG_NAME ? null : name;
  d.colors = colorsOf(name);
  d.font = s ? TH.clean({ font: s.font }).font : { night: null, day: null };
  if (s) { d.fonts = TH.clean({ fonts: s.fonts, customFonts: d.customFonts }).fonts; if (s.bg) d.bg = TH.cleanBg(s.bg); if (s.radius != null) d.radius = TH.cleanRadius(s.radius); }
  preview(d);
}

async function applyTheme() {
  HT.busy = true; refreshState();
  try {
    await themeSave(HT.draft);
    HT.base = copy(HT.draft); HT.draft = null; if (!themeDevice()) TH.cache(HT.base);
    say(themeDevice() ? "Applied on this device only." : "Applied. Every screen, including the TV, now shows this theme.");
  } catch { say("Could not save. Is the server running?", true); }
  HT.busy = false; renderTheme();
}
function revertTheme() { HT.draft = null; TH.apply(HT.base); renderTheme(); }

async function saveAs(name) {
  name = name.replace(/\s+/g, " ").trim().slice(0, 40);
  if (!name || name === ORIG_NAME || (HT.builtin && HT.builtin[name])) return say("Pick a name that is not one of the built-in themes.", true);
  const d = copy(ensureDraft());
  d.library[name] = { colors: d.colors, fonts: d.fonts, font: d.font, bg: d.bg, radius: d.radius };
  d.active = name; HT.draft = d;
  await applyTheme(); say(`Saved as "${name}" and applied.`);
}
async function deleteSaved(name) {
  if (!confirm(`Delete the saved theme "${name}"? The colours showing now stay.`)) return;
  const d = copy(ensureDraft()); delete d.library[name]; if (d.active === name) d.active = null; HT.draft = d;
  await applyTheme(); say(`Deleted "${name}".`);
}
function download() {
  const d = HT.draft || HT.base, name = d.active || "My HomeDrop theme";
  const own = (id) => d.customFonts.some((c) => c.id === id);      // a font file does not travel inside a theme file
  const text = JSON.stringify({ format: "homedrop-theme", version: 1, name, colors: d.colors, fonts: { title: own(d.fonts.title) ? "default" : d.fonts.title, text: own(d.fonts.text) ? "default" : d.fonts.text }, font: d.font, bg: { fit: d.bg.fit, opacity: d.bg.opacity }, radius: d.radius }, null, 1);
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name.replace(/[^\w -]+/g, "").trim().replace(/ +/g, "-").toLowerCase() + ".homedrop-theme.json" });
  document.body.append(a); a.click(); a.remove();
}
const d0bg = () => (HT.draft || HT.base).bg.file;   // a theme file never carries a picture, only how to show one
async function openFile(file) {
  try {
    if (file.size > 200000) throw new Error("That file is too big to be a theme.");
    const j = JSON.parse(await file.text());
    if (j.format !== "homedrop-theme") throw new Error("That is not a HomeDrop theme file.");
    const d = copy(ensureDraft()), t = TH.clean({ colors: j.colors, fonts: j.fonts, font: j.font, radius: j.radius, bg: { ...(j.bg || {}), file: d0bg() } });
    d.radius = t.radius; d.colors = t.colors; d.fonts = t.fonts; d.font = t.font; d.bg = t.bg; d.active = null;
    preview(d); renderTheme(); say(`Loaded "${String(j.name || "theme").slice(0, 40)}". It is showing now; press Apply to keep it.`);
  } catch (e) { say(e.message || "Could not read that file.", true); }
}

/* ---------- the page ---------- */
const swatchStrip = (c) => el("span", { class: "strip", "aria-hidden": "true" },
  ...[c.page, c.main.bg, c.main.button, c.main.accent, c.alt.bg, c.hero.bg].map((x) => el("i", { style: "background:" + x })));

async function renderTheme() {
  const root = $("#t-theme"), keep = root.parentElement ? root.parentElement.scrollTop : 0;
  await themeBuiltin();
  const d = ensureDraft(), look = lookNow();
  if (!dirty()) HT.draft = null;
  const cur = HT.draft || HT.base;
  const kids = [];

  const scopeBtn = (v, label) => el("button", { type: "button", role: "radio", "aria-checked": String(TH.scopeOf("theme") === v), class: "segb", onclick: async () => {
    if (TH.scopeOf("theme") === v) return;
    if (dirty()) { HT.draft = null; }
    if (v === "device") { TH.setOwn("theme", HT.base); TH.setScope("theme", "device"); HT.base = TH.clean(HT.base); }   // start from what is showing now
    else { TH.setScope("theme", "all"); }
    HT.draft = null; await themeSync(); TH.apply(HT.base); renderTheme();
  } }, label);
  /* 1 Look */
  const seg = (v, label) => el("button", { type: "button", role: "radio", "aria-checked": String(TH.getPref() === v), class: "segb", onclick: () => { TH.setPref(v); renderTheme(); } }, label);
  kids.push(el("div", { class: "card" }, el("strong", {}, "Look"),
    el("div", { class: "seg", role: "radiogroup", "aria-label": "Day or night" }, seg("system", "Match device"), seg("dark", "Night"), seg("light", "Day")),
    el("div", { class: "mute" }, "Day or night is kept in this browser only."),
    el("strong", { style: "display:block;margin-top:14px" }, "Use these settings on"),
    el("div", { class: "seg", role: "radiogroup", "aria-label": "Where the theme applies" }, scopeBtn("all", "Every screen"), scopeBtn("device", "This device only")),
    el("div", { class: "mute" }, themeDevice() ? "This phone or computer keeps its own colours, background and corners. The TV and everyone else keep the household theme." : "Everyone, including the TV, sees the same theme. Choose This device only to give just this screen its own.")));

  /* 2 Theme gallery */
  const card = (name, colors, kind) => {
    const b = el("button", { type: "button", class: "tcard", "data-name": name, "aria-pressed": "false", onclick: () => { pickTheme(name); } }, swatchStrip(colors[look]), el("span", { class: "tn" }, name), kind ? el("em", {}, kind) : "");
    return b;
  };
  const gal = el("div", { class: "tgal" });
  gal.append(card(ORIG_NAME, TH.ORIGINAL, "yours"));
  Object.keys(cur.library).sort().forEach((n) => gal.append(card(n, TH.clean({ colors: cur.library[n].colors }).colors, "saved")));
  Object.keys(HT.builtin).sort((a, b) => a.localeCompare(b)).forEach((n) => gal.append(card(n, TH.clean({ colors: HT.builtin[n] }).colors)));
  const sel = cur.active && cur.library[cur.active];
  kids.push(el("div", { class: "card" }, el("div", { class: "row", style: "justify-content:space-between" }, el("strong", {}, "Theme"), el("span", { class: "mute", id: "th-use" }, "In use: " + labelNow())),
    el("div", { class: "mute" }, "A theme is the colours for every screen, day and night. Pick one to preview it; Apply keeps it for everyone, including the TV."),
    gal,
    el("div", { class: "row", style: "margin-top:12px;gap:8px;flex-wrap:wrap" },
      el("button", { class: "p", id: "th-apply", disabled: "", onclick: applyTheme }, "Apply"),
      el("button", { class: "l", id: "th-revert", disabled: "", onclick: revertTheme }, "Revert"),
      sel ? el("button", { class: "l", onclick: () => deleteSaved(cur.active) }, "Delete this saved theme") : "",
      el("span", { class: "pend", id: "th-pending", hidden: "" }, "Showing a preview: Apply to keep it.")),
    el("p", { id: "th-msg", class: "msg", role: "status", hidden: "" })));

  /* 3 Text: colour + typefaces */
  const fcol = cur.font[look], c = cur.colors[look];
  const sw = el("div", { class: "swrow" }, el("button", { type: "button", class: "def" + (!fcol ? " on" : ""), "aria-pressed": String(!fcol), onclick: () => { const x = copy(ensureDraft()); x.font[look] = null; preview(x); renderTheme(); } }, "Theme's own"));
  SWATCHES.forEach((h) => sw.append(el("button", { type: "button", class: "sw" + (fcol === h ? " on" : ""), style: "background:" + h, "aria-label": "Text colour " + h, "aria-pressed": String(fcol === h), onclick: () => { const x = copy(ensureDraft()); x.font[look] = h; preview(x); renderTheme(); } })));
  const custom = el("input", { type: "color", value: fcol || c.main.text, "aria-label": "Any text colour" });
  custom.addEventListener("input", () => { const x = copy(ensureDraft()); x.font[look] = custom.value; HT.draft = TH.clean(x); TH.apply(HT.draft); refreshState(); warn(); });
  sw.append(el("label", { class: "custom" }, custom, el("span", {}, "Custom")));
  const warnEl = el("p", { class: "warn", id: "th-warn", hidden: "" });
  const warn = () => {
    const f = (HT.draft || HT.base).font[look], cc = (HT.draft || HT.base).colors[look];
    const w = f ? Math.min(TH.contrast(f, cc.main.bg), TH.contrast(f, cc.page)) : 21;
    warnEl.hidden = w >= 4.5; warnEl.textContent = `This text colour is hard to read on some panels (contrast ${w.toFixed(1)}:1; aim for 4.5 or more).`;
  };
  const fsel = (key, only) => {
    const s = el("select", { "aria-label": key === "title" ? "Titles typeface" : "Text typeface" });
    if (cur.customFonts.length) { const g = el("optgroup", { label: "Your fonts" }); cur.customFonts.forEach((f) => g.append(el("option", { value: f.id, ...(f.id === cur.fonts[key] ? { selected: "" } : {}) }, f.name))); s.append(g); }
    TH.FONTS.filter((f) => !only || !f.titleOnly).forEach((f) => s.append(el("option", { value: f.id, ...(f.id === cur.fonts[key] ? { selected: "" } : {}) }, f.label)));
    s.onchange = () => { const x = copy(ensureDraft()); x.fonts[key] = s.value; preview(x); };
    return s;
  };
  kids.push(el("div", { class: "card" }, el("strong", {}, "Text"),
    el("div", { class: "mute" }, "Text colour for the " + (look === "night" ? "night" : "day") + " look, over whatever the theme says."), sw, warnEl,
    el("div", { class: "fgrid" }, el("label", {}, el("span", {}, "Titles"), fsel("title", false)), el("label", {}, el("span", {}, "Regular text"), fsel("text", true))),
    el("div", { class: "sample" }, el("div", { class: "st" }, "Pizza night at six"), el("div", {}, "Chores are done, the shopping list has milk, and the photos from Saturday are in."))));

  /* 3a Your own fonts */
  const ffile = el("input", { type: "file", accept: ".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf", hidden: "" });
  const fontKind = (b) => { const h = String.fromCharCode(...b.slice(0, 4)); return h === "wOF2" || h === "wOFF" || h === "OTTO" || h === "true" || (b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0); };
  ffile.onchange = async () => {
    const f = ffile.files[0]; ffile.value = ""; if (!f) return;
    try {
      if (!TH.FONT_FILE.test(f.name)) throw new Error("Choose a .woff2, .woff, .ttf or .otf font file.");
      if (f.size > 3 * 1024 * 1024) throw new Error("That font file is over 3 MB.");
      if (!fontKind(new Uint8Array(await f.slice(0, 4).arrayBuffer()))) throw new Error("That does not look like a font file.");
      if ((HT.draft || HT.base).customFonts.length >= 12) throw new Error("You can add up to 12 fonts. Remove one first.");
      const r = await fetch("cgi-bin/api?a=upload&name=" + encodeURIComponent(f.name), { method: "POST", headers: H, body: f });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || "upload failed");
      const x = copy(ensureDraft()), id = "cf-" + Math.random().toString(36).slice(2, 8).padEnd(4, "0");
      x.customFonts.push({ id, name: j.name.replace(FONT_EXT_TRIM, "").replace(/[-_]+/g, " ").slice(0, 40), file: j.name });
      preview(x); renderTheme(); say(`Added "${x.customFonts[x.customFonts.length - 1].name}". Choose it in Titles or Regular text below, then press Apply.`);
    } catch (e) { say(e.message, true); }
  };
  const mine = (HT.draft || HT.base).customFonts;
  kids.push(el("div", { class: "card" }, el("strong", {}, "Your fonts"),
    el("div", { class: "mute" }, "Add a font file (.woff2, .woff, .ttf or .otf) and it appears in the Titles and Regular text lists below. The file is kept in Files. Only add fonts you are licensed to use."),
    ...mine.map((f) => el("div", { class: "row", style: "gap:8px;margin-top:8px" }, el("span", { class: "grow", style: "flex:1;font-family:'HD " + f.id + "',system-ui;font-size:1.2rem" }, f.name + " — Pizza night at six"),
      el("button", { class: "l", type: "button", onclick: () => { const x = copy(ensureDraft()); x.customFonts = x.customFonts.filter((c) => c.id !== f.id); for (const k of ["title", "text"]) if (x.fonts[k] === f.id) x.fonts[k] = "default"; preview(x); renderTheme(); } }, "Remove"))),
    el("div", { class: "row", style: "margin-top:10px" }, el("button", { class: "l", type: "button", onclick: () => ffile.click() }, "＋ Add a font…"), ffile),
    el("div", { class: "mute", style: "margin-top:6px" }, "Fonts are part of the theme, so Apply keeps them for the screens you chose. The Babysitter link page uses a standard font instead.")));

  /* 3b Background picture, how it is shown, panel opacity */
  const bgc = cur.bg;
  let imgs = [];
  try { const l = await (await fetch("cgi-bin/api?a=list", { cache: "no-store" })).json(); imgs = (l.files || []).filter((f) => /\.(jpe?g|png|gif|webp|avif|bmp)$/i.test(f.name) || TH.isVideo(f.name)).sort((a, b) => b.mtime - a.mtime); } catch { /* offline */ }
  const setBg = (patch) => { const x = copy(ensureDraft()); x.bg = TH.cleanBg({ ...x.bg, ...patch }); preview(x); };
  const pics = el("div", { class: "pics" }, el("button", { type: "button", class: "pic none", "aria-pressed": String(!bgc.file), onclick: () => { setBg({ file: null }); renderTheme(); } }, "None"));
  imgs.forEach((f) => pics.append(el("button", { type: "button", class: "pic", title: f.name, "aria-label": f.name, "aria-pressed": String(bgc.file === f.name), onclick: () => { setBg({ file: f.name }); renderTheme(); } },
    TH.isVideo(f.name) ? el("span", { class: "vidpic" }, el("video", { src: "files/" + encodeURIComponent(f.name) + "#t=0.1", preload: "metadata", muted: "", playsinline: "" }), el("i", {}, "▶"))
      : el("img", { src: f.thumb ? "thumbs/" + encodeURIComponent(f.name) + ".jpg" : "files/" + encodeURIComponent(f.name), alt: "", loading: "lazy" }))));
  const upl = el("input", { type: "file", accept: "image/*,video/*", hidden: "" });
  upl.onchange = async () => {
    const f = upl.files[0]; upl.value = ""; if (!f) return;
    try {
      const r = await fetch("cgi-bin/api?a=upload&name=" + encodeURIComponent(f.name), { method: "POST", headers: H, body: f });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || "upload failed");
      setBg({ file: j.name }); renderTheme(); say(`Added ${j.name} to Files and chose it. Apply to keep it.`);
    } catch (e) { say(e.message, true); }
  };
  const FIT_LABELS = { cover: "Fill the screen (crops the edges)", contain: "Fit the whole picture", stretch: "Stretch to the screen", actual: "Actual size, centred", tile: "Tile it (pictures only)" };
  const fit = el("select", { "aria-label": "How the picture is shown" });
  TH.FITS.forEach((k) => fit.append(el("option", { value: k, ...(k === bgc.fit ? { selected: "" } : {}) }, FIT_LABELS[k])));
  fit.onchange = () => setBg({ fit: fit.value });
  const opv = el("output", {}, bgc.opacity + "%");
  const op = el("input", { type: "range", min: "30", max: "100", step: "5", value: String(bgc.opacity), "aria-label": "Panel opacity" });
  op.addEventListener("input", () => { opv.textContent = op.value + "%"; const x = copy(ensureDraft()); x.bg = TH.cleanBg({ ...x.bg, opacity: +op.value }); HT.draft = TH.clean(x); TH.apply(HT.draft); refreshState(); });
  kids.push(el("div", { class: "card" }, el("strong", {}, "Background picture or video"),
    el("div", { class: "mute" }, "Pick a picture or a video from your Files, or add one. It shows behind every screen, including the TV. Videos play silently on a loop."),
    pics,
    el("div", { class: "row", style: "gap:8px;margin-top:10px;flex-wrap:wrap" }, el("button", { class: "l", type: "button", onclick: () => upl.click() }, "＋ Add a picture…"), upl,
      imgs.length ? "" : el("span", { class: "mute" }, "No pictures in Files yet.")),
    el("div", { class: "fgrid", style: "margin-top:12px" }, el("label", {}, el("span", {}, "How it is shown"), fit), el("label", {}, el("span", {}, "Panel opacity"), el("span", { class: "oprow" }, op, opv))),
    el("div", { class: "mute", style: "margin-top:6px" }, "Lower the opacity to let the picture show through the panels; keep it high where you need to read.")));

  /* 3c Corners */
  const rOn = cur.radius > 0;
  const rv = el("output", {}, cur.radius + " px");
  const rs = el("input", { type: "range", min: "0", max: "32", step: "1", value: String(cur.radius), "aria-label": "How round the corners are", ...(rOn ? {} : { disabled: "" }) });
  const setRadius = (n) => { const x = copy(ensureDraft()); x.radius = TH.cleanRadius(n); HT.draft = TH.clean(x); TH.apply(HT.draft); refreshState(); };
  rs.addEventListener("input", () => { rv.textContent = rs.value + " px"; setRadius(+rs.value); });
  const rc = el("input", { type: "checkbox", id: "th-round", ...(rOn ? { checked: "" } : {}) });
  rc.onchange = () => { const n = rc.checked ? (+rs.value > 0 ? +rs.value : 14) : 0; rs.disabled = !rc.checked; if (rc.checked) { rs.value = String(n); rv.textContent = n + " px"; } else rv.textContent = "0 px"; setRadius(n); };
  kids.push(el("div", { class: "card" }, el("strong", {}, "Corners"),
    el("div", { class: "mute" }, "Square corners are HomeDrop's own look. Turn on rounded corners and slide to choose how round the panels, buttons and boxes are."),
    el("label", { class: "opt", style: "color:var(--ink)", for: "th-round" }, rc, "Rounded corners"),
    el("div", { class: "oprow", style: "margin-top:8px" }, rs, rv),
    el("div", { class: "rsample", "aria-hidden": "true" }, el("span", {}, "Panel"), el("span", { class: "rb" }, "Button"))));

  /* 4 Tweak colours */
  const ROLES = [["page", "Page", (k) => k.page, (k, v) => (k.page = v)], ["panel", "Panel", (k) => k.main.bg, (k, v) => (k.main.bg = v)], ["text", "Text", (k) => k.main.text, (k, v) => (k.main.text = v)],
    ["border", "Lines", (k) => k.main.border, (k, v) => { k.main.border = v; if (k.main.shadow) k.main.shadow = v; }], ["button", "Buttons & orange tiles", (k) => k.main.button, (k, v) => (k.main.button = v)],
    ["onbtn", "Text on buttons", (k) => k.main.onButton, (k, v) => (k.main.onButton = v)], ["acc", "Yellow tiles", (k) => k.main.accent, (k, v) => (k.main.accent = v)], ["onacc", "Text on yellow", (k) => k.main.onAccent, (k, v) => (k.main.onAccent = v)],
    ["alt", "Green tiles", (k) => k.alt.bg, (k, v) => (k.alt.bg = v)], ["onalt", "Text on green", (k) => k.alt.text, (k, v) => (k.alt.text = v)], ["hero", "Blue tiles", (k) => k.hero.bg, (k, v) => (k.hero.bg = v)], ["onhero", "Text on blue", (k) => k.hero.text, (k, v) => (k.hero.text = v)]];
  const grid = el("div", { class: "cgrid" });
  ROLES.forEach(([id, label, get, set]) => {
    const inp = el("input", { type: "color", value: get(cur.colors[look]), "aria-label": label });
    inp.addEventListener("input", () => { const x = copy(ensureDraft()); set(x.colors[look], inp.value); x.active = null; HT.draft = TH.clean(x); TH.apply(HT.draft); refreshState(); });
    grid.append(el("label", {}, inp, el("span", {}, label)));
  });
  kids.push(el("details", { class: "card" }, el("summary", {}, el("strong", {}, "Tweak colours"), el("span", { class: "mute" }, "  for the " + (look === "night" ? "night" : "day") + " look")), el("div", { class: "mute" }, "Change any colour. Switch Look above to tweak the other one."), grid));

  /* 5 Save and share */
  const nm = el("input", { type: "text", id: "th-name", maxlength: "40", placeholder: "Theme name, e.g. Kitchen night", "aria-label": "Theme name" });
  nm.addEventListener("input", refreshState);
  const file = el("input", { type: "file", accept: ".json,application/json", hidden: "" });
  file.onchange = () => { if (file.files[0]) openFile(file.files[0]); file.value = ""; };
  kids.push(el("div", { class: "card" }, el("strong", {}, "Save and share"),
    el("form", { class: "row", style: "gap:8px;margin-top:8px", onsubmit: "return false" }, nm, el("button", { class: "p", type: "button", id: "th-savebtn", disabled: "", onclick: () => saveAs(nm.value) }, "Save theme")),
    el("div", { class: "row", style: "gap:8px;flex-wrap:wrap;margin-top:10px" }, el("button", { class: "l", onclick: download }, "Download theme file"), el("button", { class: "l", onclick: () => file.click() }, "Load theme file…"), file,
      el("button", { class: "l", onclick: () => { const x = copy(ensureDraft()); x.colors = copy(TH.ORIGINAL); x.fonts = { title: "default", text: "default" }; x.font = { night: null, day: null }; x.bg = TH.cleanBg(null); x.radius = 0; x.active = null; preview(x); renderTheme(); } }, "Back to HomeDrop's own look")),
    el("div", { class: "mute", style: "margin-top:8px" }, "Text colour and typefaces are part of the theme, so Save theme keeps them too. Saved themes are kept on the server for everyone.")));

  root.replaceChildren(...kids);
  warn(); refreshState();
  if (root.parentElement) root.parentElement.scrollTop = keep;
}

themeSync();
setInterval(() => { if (!dirty()) themeSync(); }, 60000);

/* ---------- Projects tab: the Project Map (Gantt chart) from /gantt/, same look as the rest ---------- */
function renderProjects() {
  const root = $("#t-projects");
  let f = root.querySelector("iframe");
  if (!f) { f = el("iframe", { src: "gantt/", title: "Project Map", loading: "lazy", allow: "fullscreen" }); root.append(f); }
  fitProjects();
}
function fitProjects() {
  const f = $("#t-projects iframe"); if (!f || $("#t-projects").hidden) return;
  const top = f.getBoundingClientRect().top, bottom = matchMedia("(max-width:759px)").matches ? 62 : 0;
  f.style.height = Math.max(320, innerHeight - top - bottom - (matchMedia("(max-width:759px)").matches ? 0 : 8)) + "px";
}
addEventListener("resize", fitProjects);

/* ---------- from the Gallery: "Set as background" (saved for everyone, with Undo) ---------- */
async function setBackground(name) {
  try {
    const cur = await themeLoad(), prev = copy(cur.bg), next = copy(cur);
    next.bg = TH.cleanBg({ ...cur.bg, file: name });
    const save = async (t) => { await themeSave(t); HT.base = copy(t); HT.draft = null; TH.apply(HT.base); if (!themeDevice()) TH.cache(HT.base); if (curTab === "theme") renderTheme(); };
    await save(next);
    toast("Background set to " + name + (themeDevice() ? " (this device only)" : ""), "Undo", async () => { const back = copy(next); back.bg = prev; await save(back); });
  } catch { err("Could not set the background. Is the server running?"); }
}

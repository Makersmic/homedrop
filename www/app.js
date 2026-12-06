"use strict";
const $ = s => document.querySelector(s);
const H = {"X-Requested-With": "homedrop"};
try { if (localStorage.pin) H["X-Pin"] = localStorage.pin; } catch {}
// Optional household PIN: when the server answers 401, ask once, remember, retry.
function askPin() {
  const p = prompt("Household PIN needed to make changes:");
  if (!p) return null;
  H["X-Pin"] = p; try { localStorage.pin = p; } catch {}
  return p;
}
const _fetch = window.fetch.bind(window);
window.fetch = async (u, o = {}) => {
  let r = await _fetch(u, o);
  if (r.status === 401 && String(u).startsWith("cgi-bin/api") && o.method === "POST") {
    const p = askPin();
    if (p) { r = await _fetch(u, {...o, headers: {...(o.headers || {}), "X-Pin": p}}); if (r.status === 401) { delete H["X-Pin"]; try { delete localStorage.pin; } catch {} } }
  }
  return r;
};
const err = m => { $("#err").textContent = m || ""; if (m) setTimeout(() => $("#err").textContent = "", 6000); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) typeof v === "function" ? e[k] = v : e.setAttribute(k, v);   // onclick, onsubmit… as real handlers
  kids.forEach(k => e.append(k));
  return e;
};
const human = n => n > 1e9 ? (n/1e9).toFixed(1)+" GB" : n > 1e6 ? (n/1e6).toFixed(1)+" MB" : n > 1e3 ? Math.round(n/1e3)+" KB" : n+" B";

/* ---------- storage helpers: versioned read-modify-write (safe if two phones edit at once) ---------- */
async function loadV(name) {
  const r = await fetch("cgi-bin/api?a=get&n=" + name, {cache: "no-store"});
  if (!r.ok) throw new Error("load failed");
  return {data: await r.json(), ver: r.headers.get("X-Version")};
}
async function load(name) { return (await loadV(name)).data; }
async function mutate(name, fn) {
  try {
    for (let i = 0; i < 4; i++) {            // retry if someone else saved in between
      const {data, ver} = await loadV(name);
      const out = fn(data) || data;
      const r = await fetch("cgi-bin/api?a=put&n=" + name + (ver ? "&base=" + ver : ""), {method: "POST", headers: H, body: JSON.stringify(out)});
      if (r.status === 409) continue;
      if (!r.ok) throw new Error((await r.json()).error || "save failed");
      stats(); noteChanged(name);
      return out;
    }
    throw new Error("Someone else was editing at the same moment. Please try again.");
  } catch (e) { err(e.message); throw e; }
}
// delete an item with an Undo toast
async function removeItem(store, id, label, after) {
  let removed = null, idx = -1;
  await mutate(store, a => { idx = a.findIndex(x => x.id === id); removed = idx < 0 ? null : a[idx]; return idx < 0 ? a : a.filter(x => x.id !== id); });
  if (removed) toast("Deleted " + label, "Undo", async () => {
    await mutate(store, a => { if (!a.some(x => x.id === removed.id)) a.splice(Math.min(idx, a.length), 0, removed); });
    if (after) after();
  });
  if (after) after();
}

/* ---------- tabs ----------
   Main rail: Today, Calendar, Gallery, Weather, Shopping, Chores, Recipes, Notes, Projects, Settings.
   Settings pops out a second rail with Theme, View, WiFi, Photos, Files and Info (on a phone: a strip across the top of the page). */
const SETTINGS = ["theme", "view", "wifi", "photos", "files", "system", "info"];
const LABELS = {today: "Today", calendar: "Calendar", gallery: "Gallery", weather: "Weather", shopping: "Shopping", chores: "Chores", recipes: "Recipes", notes: "Notes", family: "Family", sitter: "Babysitter", games: "Games", projects: "Projects", apps: "Apps", settings: "Settings", theme: "Theme", view: "View", wifi: "WiFi", info: "Info", system: "System", photos: "Photos", files: "Files"};
const MAIN = ["today", "calendar", "gallery", "weather", "shopping", "chores", "recipes", "notes", "family", "sitter", "games", "projects", "apps", "settings"];
const TABS = [...MAIN.filter(t => t !== "settings"), ...SETTINGS].map(t => [t, LABELS[t]]);
const PHONE_MORE = ["weather", "chores", "recipes", "notes", "family", "sitter", "games", "projects", "apps", "settings"];   // the rest sit in the bottom bar
const tabs = $("#tabs");
let curTab = "today";
const lastSub = () => { try { return SETTINGS.includes(localStorage.sub) ? localStorage.sub : "theme"; } catch { return "theme"; } };
function show(id) {
  if (id === "settings") id = lastSub();
  if (id === "projects" && noProjects) id = "today";
  if (typeof tabHidden === "function" && tabHidden(id)) id = SETTINGS.includes(id) ? "theme" : "today";
  curTab = id;
  const inSettings = SETTINGS.includes(id);
  TABS.forEach(([t]) => $("#t-" + t).hidden = t !== id);
  [...tabs.children].forEach(b => b.setAttribute("aria-selected", b.id === "morebtn" ? String(PHONE_MORE.includes(id) || inSettings) : String(b.dataset.t === id || (b.dataset.t === "settings" && inSettings))));
  document.querySelector(".shell").classList.toggle("sub-open", inSettings);
  document.querySelectorAll("#subnav button, #subbar button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.t === id)));
  if (typeof sheet !== "undefined") { sheet.hidden = true; moreBtn.setAttribute("aria-expanded", "false"); }
  try { localStorage.tab = id; if (inSettings) localStorage.sub = id; } catch {}
  stats();
  ({today: renderToday, wifi: renderInfo, info: renderAbout, system: renderSystem, view: renderView, files: loadFiles, photos: renderPhotos, gallery: renderMedia, weather: renderWeather, calendar: renderCal, shopping: () => renderList("shopping"), chores: () => renderList("chores"), recipes: renderRecipes, notes: renderNotes, family: renderFamily, sitter: renderSitter, theme: renderTheme, games: renderGames, projects: renderProjects, apps: renderApps})[id]();
}
const ICONS = {
  today: '<rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><path d="M13 17h8M17 13v8"/>',
  system: '<rect x="3" y="4" width="18" height="7"/><rect x="3" y="13" width="18" height="7"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v1"/>',
  wifi: '<path d="M3 9a14 14 0 0 1 18 0M6 12.5a9.5 9.5 0 0 1 12 0M9 16a5 5 0 0 1 6 0"/><path d="M12 19.5v.5"/>',
  view: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  files: '<path d="M3 6h7l2 2h9v11H3z"/>',
  photos: '<rect x="3" y="4" width="18" height="16"/><circle cx="9" cy="10" r="2"/><path d="M3 18l6-5 4 3 3-2 5 4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  weather: '<circle cx="9" cy="9" r="3.5"/><path d="M9 2v2M2 9h2M4 4l1.5 1.5M14 4l-1.5 1.5"/><path d="M8 20h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5 1A3.5 3.5 0 0 0 8 20z"/>',
  shopping: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  chores: '<path d="M4 6l2 2 3-3M4 14l2 2 3-3M12 7h8M12 15h8"/>',
  recipes: '<path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z"/><path d="M8 3c0 2 2 2 2 4M13 3c0 2 2 2 2 4"/>',
  notes: '<path d="M4 4h16v11l-5 5H4z"/><path d="M15 20v-5h5"/>',
  projects: '<path d="M4 5h9M7 10h12M10 15h9M4 20h12"/>',
  apps: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><circle cx="17.5" cy="17.5" r="3.5"/>',
  games: '<rect x="3" y="8" width="18" height="10" rx="4"/><path d="M8 11v4M6 13h4"/><circle cx="15.5" cy="12" r="1"/><circle cx="17.5" cy="14" r="1"/>',
  theme: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.4.2-2.8 1.8-2.8H18a3 3 0 0 0 3-3c0-5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>'
  ,sitter: '<circle cx="12" cy="8" r="3.2"/><path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/>',
  family: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
  gallery: '<rect x="3" y="4" width="18" height="16"/><path d="M10 9l5 3-5 3z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>'
};
const tabIcon = t => { const ic = el("span", {class: "ic", "aria-hidden": "true"}); ic.innerHTML = '<svg viewBox="0 0 24 24" stroke-linecap="square">' + ICONS[t] + "</svg>"; return ic; };   // static, trusted strings
MAIN.forEach(t => tabs.append(el("button", {role: "tab", "data-t": t, class: PHONE_MORE.includes(t) ? "sec" : "", onclick: () => show(t)}, tabIcon(t), el("span", {class: "lb"}, LABELS[t]))));
/* the second rail (desktop) and the strip (phone) for Settings */
const subnav = el("nav", {id: "subnav", role: "tablist", "aria-label": "Settings"});
const subbar = el("div", {id: "subbar", role: "tablist", "aria-label": "Settings"});
SETTINGS.forEach(t => {
  subnav.append(el("button", {role: "tab", "data-t": t, onclick: () => show(t)}, tabIcon(t), el("span", {class: "lb"}, LABELS[t])));
  subbar.append(el("button", {role: "tab", "data-t": t, onclick: () => show(t)}, el("span", {class: "lb"}, LABELS[t])));
});
tabs.after(subnav);
document.querySelector("main").prepend(subbar);

/* ---------- phone: bottom tab bar + "More" sheet (CSS hides all of this on bigger screens) ---------- */
const moreBtn = el("button", {role: "tab", id: "morebtn", class: "morebtn", "aria-haspopup": "true", "aria-expanded": "false", onclick: () => toggleMore()}, (() => { const i = el("span", {class: "ic", "aria-hidden": "true"}); i.innerHTML = '<svg viewBox="0 0 24 24" stroke-linecap="square"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>'; return i; })(), el("span", {class: "lb"}, "More"));
tabs.append(moreBtn);
const sheet = el("div", {id: "moresheet", hidden: ""});
const sheetBack = el("div", {class: "back", onclick: () => toggleMore(false)});
const sheetGrid = el("div", {class: "grid", role: "menu"});
PHONE_MORE.forEach(t => sheetGrid.append(el("button", {role: "menuitem", "data-t": t, onclick: () => { toggleMore(false); show(t); }}, tabIcon(t), el("span", {}, LABELS[t]))));
sheet.append(sheetBack, sheetGrid);
document.body.append(sheet);
function toggleMore(on) {
  const open = on === undefined ? sheet.hidden : on;
  sheet.hidden = !open; moreBtn.setAttribute("aria-expanded", String(open));
}
document.addEventListener("keydown", e => { if (e.key === "Escape" && !sheet.hidden) toggleMore(false); });

/* The Projects tab only appears when the Project Map (gantt/) is installed */
let noProjects = false;
fetch("gantt/", {method: "HEAD", cache: "no-store"}).then(r => { if (r.status === 404) hideProjects(); }).catch(() => {});
function hideProjects() {
  noProjects = true;
  document.querySelectorAll('[data-t="projects"]').forEach(b => b.remove());
  if (curTab === "projects") show("today");
}

/* ---------- header stat tiles (double as shortcuts) ---------- */
$("#today").textContent = new Date().toLocaleDateString([], {weekday: "short", month: "short", day: "numeric"});
const STATS = [["files","Files","files","c-sage"],["events","Today","calendar","c-org"],["buy","Buy","shopping","c-mus"],["chores","Chores","chores","c-teal"]];
STATS.forEach(([k, label, tab, c]) => $("#stats").append(el("button", {class: "stat " + c, "data-k": k, onclick: () => show(tab)}, el("b", {}, "–"), el("span", {}, label))));
async function stats() {
  try {
    const d = await (await fetch("cgi-bin/api?a=summary", {cache: "no-store"})).json();
    const t = ymd(new Date());
    const v = {files: d.files, events: d.calendar.filter(e => occurs(e, t)).length, buy: d.shopping.filter(x => !x.done).length, chores: d.chores.filter(c => !choreDone(c)).length};
    for (const k in v) $('.stat[data-k="' + k + '"] b').textContent = v[k];
    window.trashCount = d.trash;
  } catch {}
}

/* ---------- files ---------- */
async function loadFiles() {
  try {
    const d = await (await fetch("cgi-bin/api?a=list", {cache: "no-store"})).json();
    if (d.error) throw new Error(d.error);
    $("#free").textContent = human(d.free) + " free";
    const ul = $("#files"); ul.replaceChildren();
    d.files.sort((a, b) => b.mtime - a.mtime);
    if (!d.files.length) ul.append(el("li", {class: "mute"}, "Nothing here yet."));
    for (const f of d.files) {
      ul.append(el("li", {},
        el("div", {class: "grow"},
          el("a", {href: "files/" + encodeURIComponent(f.name), download: f.name}, f.name),
          el("div", {class: "mute"}, human(f.size) + " · " + new Date(f.mtime * 1000).toLocaleString())),
        el("button", {class: "l", onclick: () => del(f.name)}, "Delete")));
    }
    renderTrash();
  } catch (e) { err(e.message); }
}
async function trashFile(name) {
  const r = await fetch("cgi-bin/api?a=delete&name=" + encodeURIComponent(name), {method: "POST", headers: H});
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok) { err(d.error || "couldn't delete"); return false; }
  toast("Moved to Trash: " + name, "Undo", async () => {
    await fetch("cgi-bin/api?a=restore&id=" + encodeURIComponent(d.id), {method: "POST", headers: H});
    show(curTab);
  });
  stats();
  return true;
}
async function del(name) { if (await trashFile(name)) loadFiles(); }
let toastT;
function toast(m, actionLabel, action) {
  const t = $("#toast"); t.replaceChildren(m);
  if (action) t.append(el("button", {onclick: async () => { t.hidden = true; await action(); }}, actionLabel));
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, action ? 9000 : 3500);
}
let busy = 0;
window.addEventListener("beforeunload", e => { if (busy) { e.preventDefault(); e.returnValue = ""; } });
const isImg = f => /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name);
function upload(body, name) {
  return new Promise(res => {
    const pct = el("span", {}, "0%"), p = el("progress", {max: 100, value: 0, style: "grid-column:1/3"});
    const row = el("div", {class: "u"}, el("span", {}, name), pct, p);
    $("#up").append(row);
    let retried = false;
    const go = () => {
      const x = new XMLHttpRequest();
      x.open("POST", "cgi-bin/api?a=upload&name=" + encodeURIComponent(name));
      x.setRequestHeader("X-Requested-With", "homedrop");
      if (H["X-Pin"]) x.setRequestHeader("X-Pin", H["X-Pin"]);
      x.upload.onprogress = e => { p.value = e.loaded / e.total * 100; pct.textContent = Math.round(p.value) + "%"; };
      x.onloadend = () => {
        if (x.status === 401 && !retried && askPin()) { retried = true; return go(); }
        const ok = x.status === 200;
        if (!ok) { let m = "upload failed"; try { m = JSON.parse(x.responseText).error; } catch {} err(name + ": " + m); }
        row.remove();
        let saved = null; if (ok) { try { saved = JSON.parse(x.responseText).name; } catch {} }
        res(saved);
      };
      x.send(body);
    };
    go();
  });
}
async function uploadAll(list) {
  busy++; let done = 0;
  const doShrink = $("#shrink").checked;
  for (const f of list) {
    let body = f, name = f.name;
    if (doShrink && isImg(f)) {
      try { body = await shrink(f, 2400); name = f.name.replace(/\.[^.]*$/, "") + ".jpg"; }
      catch { body = f; }   // unreadable format: send the original untouched
    }
    const saved = await upload(body, name);
    if (saved) { done++; if (isImg(f)) await sendThumb(body, saved); }
  }
  busy--;
  if (done) toast("✓ " + done + (done === 1 ? " file" : " files") + " uploaded");
  show(curTab);
}
try { $("#shrink").checked = localStorage.shrink === "1"; } catch {}
$("#shrink").onchange = e => { try { localStorage.shrink = e.target.checked ? "1" : "0"; } catch {} };
$("#pick").onchange = e => { const l = [...e.target.files]; e.target.value = ""; if (l.length) uploadAll(l); };
const drop = $("#drop");
["dragenter","dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave","drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => uploadAll([...e.dataTransfer.files]));

/* ---------- calendar (multiple calendars) ---------- */
const COLORS = {orange: "var(--acc)", sage: "var(--sage)", mustard: "var(--mustard)", teal: "var(--teal)", ink: "var(--ink)", rose: "#d9667a"};
let view = new Date(); view.setDate(1);
const ymd = d => d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
let selected = ymd(new Date()), lastCal = null;
const getHide = () => { try { return JSON.parse(localStorage.calhide || "[]"); } catch { return []; } };
const setHide = a => { try { localStorage.calhide = JSON.stringify(a); } catch {} };
async function loadCals() {
  let c = await load("calendars");
  if (!c.length) c = await mutate("calendars", a => { if (!a.length) a.push({id: "family", name: "Family", color: "orange"}); });
  return c;
}
async function renderCal() {
  let cals, evs;
  try { [cals, evs] = await Promise.all([loadCals(), load("calendar")]); } catch (e) { err(e.message); return; }
  const first = cals[0].id;
  const calOf = e => cals.find(c => c.id === (e.cal || first)) || cals[0];
  const hidden = new Set(getHide());
  const vis = evs.filter(e => !hidden.has(calOf(e).id));
  const toggle = id => { const h = new Set(getHide()); h.has(id) ? h.delete(id) : h.add(id); setHide([...h]); renderCal(); };

  const chips = $("#calchips"); chips.replaceChildren();
  cals.forEach(c => chips.append(el("button", {class: "chip" + (hidden.has(c.id) ? " off" : ""), onclick: () => toggle(c.id), "aria-pressed": String(!hidden.has(c.id))},
    el("i", {style: "background:" + COLORS[c.color]}), c.name)));

  $("#mlabel").textContent = view.toLocaleString([], {month: "long", year: "numeric"});
  const g = $("#cal"); g.replaceChildren();
  ["S","M","T","W","T","F","S"].forEach(d => g.append(el("div", {class: "h"}, d)));
  for (let i = 0; i < view.getDay(); i++) g.append(el("button", {class: "pad", tabindex: -1}));
  const n = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  for (let d = 1; d <= n; d++) {
    const key = ymd(new Date(view.getFullYear(), view.getMonth(), d));
    const cs = [...new Set(vis.filter(e => occurs(e, key)).map(e => calOf(e).color))].slice(0, 4);
    const cls = [key === selected && "sel", key === ymd(new Date()) && "today", cs.length && "has"].filter(Boolean).join(" ");
    g.append(el("button", {class: cls, onclick: () => { selected = key; renderCal(); }}, String(d),
      cs.length ? el("span", {class: "dots"}, ...cs.map(c => el("i", {style: "background:" + COLORS[c]}))) : ""));
  }
  $("#dlabel").textContent = new Date(selected + "T12:00").toLocaleDateString([], {weekday: "long", month: "long", day: "numeric"});
  const ul = $("#events"); ul.replaceChildren();
  const todays = vis.filter(e => occurs(e, selected)).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  if (!todays.length) ul.append(el("li", {class: "mute"}, "No events."));
  todays.forEach(e => { const c = calOf(e); ul.append(el("li", {},
    el("span", {class: "sw", style: "background:" + COLORS[c.color]}),
    el("div", {class: "grow"}, (e.time ? e.time + "  " : "") + e.title, el("span", {class: "mute"}, "  · " + c.name + (e.who ? " · " + e.who : "") + (e.repeat ? " · ↻ " + e.repeat : ""))),
    el("button", {class: "l", "aria-label": "Delete event", onclick: () => {
      if (e.repeat && !confirm("This repeats " + e.repeat + ". Delete every occurrence?")) return;
      removeItem("calendar", e.id, e.title, renderCal);
    }}, "✕"))); });

  // add-event calendar picker
  const sel = $("#evcal"); sel.replaceChildren();
  cals.forEach(c => sel.append(el("option", {value: c.id, ...((lastCal || first) === c.id ? {selected: ""} : {})}, c.name)));
  sel.onchange = () => lastCal = sel.value;

  // manage calendars
  const mg = $("#calmgr"); mg.replaceChildren();
  cals.forEach(c => mg.append(el("li", {},
    el("span", {class: "sw", style: "background:" + COLORS[c.color]}),
    el("div", {class: "grow"}, c.name, el("span", {class: "mute"}, "  · " + evs.filter(e => calOf(e).id === c.id).length + " events")),
    el("button", {class: "l", onclick: async () => {
      const nm = prompt("Rename calendar", c.name); if (!nm || !nm.trim()) return;
      await mutate("calendars", a => { const x = a.find(y => y.id === c.id); if (x) x.name = nm.trim().slice(0, 30); }); renderCal();
    }}, "Rename"),
    cals.length > 1 ? el("button", {class: "l", onclick: async () => {
      if (!confirm("Delete calendar \"" + c.name + "\" and all its events?")) return;
      await mutate("calendar", a => a.filter(e => (e.cal || first) !== c.id));
      await mutate("calendars", a => a.filter(x => x.id !== c.id)); renderCal();
    }}, "Delete") : "")));
  renderSubscribe(cals);
  const cc = $("#calcolor"); if (!cc.options.length) Object.keys(COLORS).forEach(k => cc.append(el("option", {value: k}, k)));
}
$("#prev").onclick = () => { view.setMonth(view.getMonth() - 1); renderCal(); };
$("#next").onclick = () => { view.setMonth(view.getMonth() + 1); renderCal(); };
$("#evform").onsubmit = async e => {
  e.preventDefault();
  const item = {id: uid(), date: selected, title: $("#evt").value.trim(), cal: $("#evcal").value, time: $("#evtime").value, who: $("#evwho").value.trim(), repeat: $("#evrep").value};
  if (!item.title) return;
  lastCal = item.cal;
  await mutate("calendar", a => { a.push(item); });
  $("#evt").value = ""; $("#evtime").value = ""; $("#evrep").value = "";
  renderCal();
};
$("#calform").onsubmit = async e => {
  e.preventDefault();
  const c = {id: uid(), name: $("#calname").value.trim().slice(0, 30), color: $("#calcolor").value};
  if (!c.name) return;
  await mutate("calendars", a => { a.push(c); });
  $("#calname").value = ""; renderCal();
};

/* ---------- shopping + chores (shared checklist component) ---------- */
const LISTS = {
  shopping: {title: "Shopping list", ph: "Add item", chores: false},
  chores:   {title: "Chores", ph: "Add chore", chores: true}
};
async function renderList(name) {
  const cfg = LISTS[name], root = $("#t-" + name);
  let items = []; try { items = await load(name); } catch (e) { err(e.message); }
  const isDone = it => cfg.chores ? choreDone(it) : !!it.done;
  root.replaceChildren();
  const ul = el("ul", {class: "list"});
  items.sort((a, b) => isDone(a) - isDone(b));
  if (!items.length) ul.append(el("li", {class: "mute"}, "Empty."));
  items.forEach(it => {
    const who = cfg.chores ? choreWho(it) : it.who;
    ul.append(el("li", {class: isDone(it) ? "done" : ""},
      el("input", {type: "checkbox", "aria-label": it.text, ...(isDone(it) ? {checked: ""} : {}), onchange: async () => {
        await mutate(name, a => { const x = a.find(y => y.id === it.id); if (x) toggleDone(x, cfg.chores); }); renderList(name);
      }}),
      el("div", {class: "grow"}, it.text, who ? el("span", {class: "mute"}, "  · " + who) : "", cfg.chores && it.every ? el("span", {class: "mute"}, "  · ↻ " + it.every + (it.rot && it.rot.length > 1 ? " (rotating)" : "")) : ""),
      el("button", {class: "l", "aria-label": "Delete", onclick: () => removeItem(name, it.id, it.text, () => renderList(name))}, "✕")));
  });
  const t = el("input", {type: "text", placeholder: cfg.ph, required: "", maxlength: 80});
  const w = el("input", {type: "text", placeholder: "Who", maxlength: 20, style: "flex:0 1 90px"});
  const rep = el("select", {"aria-label": "Repeat"}, el("option", {value: ""}, "Once"), el("option", {value: "daily"}, "Daily"), el("option", {value: "weekly"}, "Weekly"));
  const rot = el("input", {type: "text", placeholder: "Rotate between (Sam, Mia, Dad)", maxlength: 80, style: "flex:1 1 100%"});
  const form = el("form", {class: "row", style: "margin-top:8px"}, t, ...(cfg.chores ? [w, rep, rot] : []), el("button", {class: "p"}, "Add"));
  form.onsubmit = async e => {
    e.preventDefault();
    if (!t.value.trim()) return;
    const item = {id: uid(), text: t.value.trim(), who: w.value.trim(), done: false};
    if (cfg.chores) { item.every = rep.value; item.rot = rot.value.split(",").map(x => x.trim()).filter(Boolean).slice(0, 8); if (item.rot.length) item.who = ""; }
    await mutate(name, a => { a.push(item); });
    renderList(name);
  };
  const clear = el("button", {class: "l", onclick: async () => { await mutate(name, a => a.filter(x => (cfg.chores && x.every) || !isDone(x))); renderList(name); }}, "Clear completed");
  root.append(el("div", {class: "card"}, el("div", {class: "row", style: "justify-content:space-between"}, el("strong", {}, cfg.title), clear), ul, form));
}

/* ---------- recipes: pinned links + own recipes with photo ---------- */
const rs = {q: "", open: null, edit: null};   // edit: null | "new" | recipe id
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } };
async function shrink(file, max = 1200) {
  let bmp;
  try { bmp = await createImageBitmap(file, {imageOrientation: "from-image"}); }
  catch { bmp = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
  const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, "image/jpeg", 0.82));
}
async function uploadPhoto(blob) {
  const r = await fetch("cgi-bin/api?a=photo", {method: "POST", headers: H, body: blob});
  const d = await r.json(); if (!r.ok) throw new Error(d.error || "photo upload failed"); return d.name;
}
const delPhoto = n => n && fetch("cgi-bin/api?a=delphoto&name=" + encodeURIComponent(n), {method: "POST", headers: H}).catch(() => {});

async function renderRecipes() {
  const root = $("#t-recipes");
  let items = []; try { items = await load("recipes"); } catch (e) { err(e.message); }
  root.replaceChildren();
  if (!rs.edit && !rs.open && typeof famRecipeInbox === "function") { const box = await famRecipeInbox(); if (box) root.append(box); }
  if (rs.edit) return recipeForm(root, rs.edit === "new" ? null : items.find(r => r.id === rs.edit));
  if (rs.open) { const r = items.find(x => x.id === rs.open); if (r) return recipeDetail(root, r); rs.open = null; }
  const q = el("input", {type: "text", placeholder: "Search recipes", value: rs.q, style: "flex:1 1 160px"});
  const add = el("button", {class: "p", onclick: () => { rs.edit = "new"; renderRecipes(); }}, "+ Add recipe");
  root.append(el("div", {class: "row", style: "margin-bottom:12px"}, q, add));
  const grid = el("div", {class: "rgrid"});
  const draw = () => {
    rs.q = q.value; grid.replaceChildren();
    const t = rs.q.toLowerCase();
    const hit = items.filter(r => !t || (r.title + " " + (r.ingredients || "")).toLowerCase().includes(t));
    if (!hit.length) grid.append(el("div", {class: "mute"}, items.length ? "No matches." : "No recipes yet. Add one or pin a link."));
    hit.sort((a, b) => b.ts - a.ts).forEach((r, i) => grid.append(el("button", {class: "rcard", onclick: () => { rs.open = r.id; renderRecipes(); }},
      el("div", {class: "ph " + (r.photo ? "img" : "p" + (i % 4))}, r.photo ? el("img", {src: "photos/" + encodeURIComponent(r.photo), alt: "", loading: "lazy"}) : String(i + 1).padStart(2, "0")),
      el("div", {class: "t"}, r.title))));
  };
  q.oninput = draw; draw(); root.append(grid);
}
function recipeDetail(root, r) {
  const url = safeUrl(r.url || "");
  root.append(el("div", {class: "card"},
    el("button", {class: "l", onclick: () => { rs.open = null; renderRecipes(); }}, "← All recipes"),
    r.photo ? el("img", {class: "rhero", src: "photos/" + encodeURIComponent(r.photo), alt: r.title}) : "",
    el("h2", {style: "margin:.2em 0"}, r.title),
    url ? el("p", {}, el("a", {href: url, target: "_blank", rel: "noopener noreferrer"}, "Open original page ↗"), el("span", {class: "mute"}, "  (" + new URL(url).hostname + ", needs internet)")) : "",
    r.ingredients ? el("div", {}, el("strong", {}, "Ingredients"), el("div", {class: "note"}, r.ingredients)) : "",
    r.steps ? el("div", {style: "margin-top:10px"}, el("strong", {}, "Steps"), el("div", {class: "note"}, r.steps)) : "",
    recipeActions(r),
    el("div", {class: "row", style: "margin-top:14px"},
      el("button", {class: "p", onclick: () => { rs.edit = r.id; renderRecipes(); }}, "Edit"),
      el("button", {class: "l", onclick: e => famSendRecipe(r, e.target.closest(".card"))}, "Send to a home"),
      el("button", {class: "l", onclick: async () => {
        if (!confirm("Delete \"" + r.title + "\"?")) return;
        await mutate("recipes", a => a.filter(x => x.id !== r.id)); delPhoto(r.photo); rs.open = null; renderRecipes();
      }}, "Delete"))));
}
function recipeForm(root, r) {
  const f = (label, node) => el("label", {}, label, node);
  const title = el("input", {type: "text", required: "", maxlength: 100, value: r ? r.title : ""});
  const url = el("input", {type: "text", inputmode: "url", placeholder: "https://… (optional, pins a web page)", maxlength: 500, value: r ? r.url || "" : ""});
  const photo = el("input", {type: "file", accept: "image/*"});
  const ing = el("textarea", {rows: 6, maxlength: 4000}); ing.value = r ? r.ingredients || "" : "";
  const steps = el("textarea", {rows: 8, maxlength: 8000}); steps.value = r ? r.steps || "" : "";
  const save = el("button", {class: "p"}, "Save");
  const form = el("form", {class: "card stack"}, el("strong", {}, r ? "Edit recipe" : "New recipe"),
    f("Title", title), f("Link to a web page", url), f(r && r.photo ? "Replace photo" : "Photo (take one or choose)", photo),
    f("Ingredients (one per line)", ing), f("Steps", steps),
    el("div", {class: "row"}, save, el("button", {type: "button", class: "l", onclick: () => { rs.edit = null; renderRecipes(); }}, "Cancel")));
  form.onsubmit = async e => {
    e.preventDefault();
    const u = url.value.trim();
    if (u && !safeUrl(u)) return err("Link must start with http:// or https://");
    save.disabled = true; save.textContent = "Saving…";
    try {
      let name = r ? r.photo : undefined;
      if (photo.files[0]) { const old = name; name = await uploadPhoto(await shrink(photo.files[0])); delPhoto(old); }
      const rec = {id: r ? r.id : uid(), ts: r ? r.ts : Date.now(), title: title.value.trim(), url: u, photo: name, ingredients: ing.value.trim(), steps: steps.value.trim()};
      await mutate("recipes", a => { const i = a.findIndex(x => x.id === rec.id); i < 0 ? a.push(rec) : (a[i] = rec); });
      rs.open = rec.id; rs.edit = null; renderRecipes();
    } catch (x) { err(x.message || "Couldn't save"); save.disabled = false; save.textContent = "Save"; }
  };
  root.append(form);
}

/* ---------- photo gallery ---------- */
const IMG = /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/i;
const thumbFail = new Set();
let galItems = [], galTiles = new Map(), lbIdx = -1, lbCanDelete = true;
const VID = /\.(mp4|m4v|mov|webm|ogv)$/i;
const isVid = n => VID.test(n);
const fileUrl = n => "files/" + encodeURIComponent(n);
const thumbUrl = n => "thumbs/" + encodeURIComponent(n) + ".jpg";
async function sendThumb(src, name) {
  try {
    const t = await shrink(src, 480);
    const r = await fetch("cgi-bin/api?a=thumb&name=" + encodeURIComponent(name), {method: "POST", headers: H, body: t});
    return r.ok;
  } catch { return false; }
}
function setTile(f, tile) {
  tile.classList.remove("wait"); tile.replaceChildren();
  if (f.thumb) tile.append(el("img", {src: thumbUrl(f.name), alt: "", loading: "lazy", draggable: "false"}));
  else if (thumbFail.has(f.name)) tile.append((f.name.split(".").pop() || "img").toUpperCase());
  else { const im = el("img", {src: fileUrl(f.name), alt: "", loading: "lazy", draggable: "false"}); im.onerror = () => { im.remove(); tile.classList.add("wait"); }; tile.append(im); }   // original shows until its small copy is made
}
let thumbBusy = false;
async function makeThumbs() {
  if (thumbBusy) return; thumbBusy = true;
  try {
    for (const f of galItems) {
      if (f.thumb || thumbFail.has(f.name) || !IMG.test(f.name)) continue;
      try {
        const blob = await (await fetch(fileUrl(f.name))).blob();
        f.thumb = await sendThumb(blob, f.name);
        if (!f.thumb) thumbFail.add(f.name);
      } catch { thumbFail.add(f.name); }
      const t = galTiles.get(f.name); if (t && t.isConnected) setTile(f, t);
    }
  } finally { thumbBusy = false; }
}
async function renderPhotos() {
  const root = $("#t-photos");
  let d;
  try { d = await (await fetch("cgi-bin/api?a=list", {cache: "no-store"})).json(); if (d.error) throw new Error(d.error); } catch (e) { err(e.message); return; }
  galItems = d.files.filter(f => IMG.test(f.name)).sort((a, b) => b.mtime - a.mtime);
  lbCanDelete = true;
  galTiles = new Map(); root.replaceChildren();
  const input = el("input", {type: "file", multiple: "", hidden: "", accept: "image/*,video/*"});
  input.onchange = () => { const l = [...input.files]; input.value = ""; if (l.length) uploadAll(l); };
  const grid = el("div", {class: "gal"});
  galItems.forEach((f, i) => {
    const tile = el("button", {class: "gt", onclick: () => openLb(i), "aria-label": f.name});
    galTiles.set(f.name, tile); setTile(f, tile); grid.append(tile);
  });
  if (!galItems.length) grid.append(el("div", {class: "mute"}, "No photos yet. Add some, or upload images on the Files tab."));
  root.append(el("div", {class: "card"},
    el("div", {class: "row", style: "justify-content:space-between"}, el("strong", {}, "Photos"), el("span", {class: "mute"}, galItems.length + " items"), galItems.length ? el("button", {class: "l", onclick: startFrame}, "▶ Slideshow") : ""),
    el("label", {class: "bigbtn", style: "margin-top:10px;min-height:56px", for: "gpick"}, "＋ Add photos"), el("div", {}, ), grid));
  root.querySelector(".card").append(input); input.id = "gpick";
  makeThumbs();
}

/* ---------- Gallery: view every photo and video in HomeDrop (viewing only; deleting is under Settings > Photos / Files) ---------- */
let mediaFilter = "all", albums = [], picking = null, renaming = false, newGallery = false;
const albumOf = id => albums.find(a => a.id === id);
const curAlbum = () => mediaFilter.startsWith("album:") ? albumOf(mediaFilter.slice(6)) : null;
async function saveAlbums(fn) { await mutate("albums", a => { fn(a); return a; }); albums = await load("albums").catch(() => albums); }
async function renderMedia() {
  const root = $("#t-gallery");
  let d;
  try { d = await (await fetch("cgi-bin/api?a=list", {cache: "no-store"})).json(); if (d.error) throw new Error(d.error); } catch (e) { err(e.message); return; }
  try { albums = (await load("albums")).filter(a => a && typeof a.id === "string" && Array.isArray(a.items)); } catch { albums = []; }
  if (mediaFilter.startsWith("album:") && !curAlbum()) mediaFilter = "all";
  const all = d.files.filter(f => IMG.test(f.name) || isVid(f.name)).sort((a, b) => b.mtime - a.mtime);
  const nP = all.filter(f => IMG.test(f.name)).length, nV = all.length - nP;
  const alb = curAlbum();
  const inAlb = alb ? all.filter(f => alb.items.includes(f.name)) : [];
  galItems = picking ? all : alb ? inAlb : all.filter(f => mediaFilter === "all" || (mediaFilter === "photos" ? IMG.test(f.name) : isVid(f.name)));
  lbCanDelete = false;
  galTiles = new Map(); root.replaceChildren();
  const pickSet = new Set(picking && alb ? alb.items : []);
  const go = k => { mediaFilter = k; picking = null; renaming = false; newGallery = false; renderMedia(); };
  const chip = (k, label, n) => el("button", {class: "chip" + (mediaFilter === k ? " sel" : ""), type: "button", "aria-pressed": String(mediaFilter === k), onclick: () => go(k)}, label + (n == null ? "" : " " + n));
  const grid = el("div", {class: "gal big"});
  const io = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const v = e.target; v.src = v.dataset.src; io.unobserve(v); } }), {rootMargin: "200px"}) : null;
  galItems.forEach((f, i) => {
    const tile = el("button", {class: "gt", onclick: () => { if (!picking) return openLb(i); if (pickSet.has(f.name)) pickSet.delete(f.name); else pickSet.add(f.name); tile.classList.toggle("picked", pickSet.has(f.name)); tile.setAttribute("aria-pressed", String(pickSet.has(f.name))); cnt.textContent = pickSet.size + " chosen"; }, "aria-label": f.name});
    if (picking) { tile.classList.toggle("picked", pickSet.has(f.name)); tile.setAttribute("aria-pressed", String(pickSet.has(f.name))); }
    if (isVid(f.name)) {
      const v = el("video", {muted: "", playsinline: "", preload: "metadata", "data-src": fileUrl(f.name) + "#t=0.1", "aria-hidden": "true"});
      v.muted = true; tile.classList.add("vid"); tile.append(v, el("span", {class: "play", "aria-hidden": "true"}, "▶"), el("span", {class: "cap"}, f.name));
      io ? io.observe(v) : (v.src = v.dataset.src);
    } else { galTiles.set(f.name, tile); setTile(f, tile); }
    if (picking) tile.append(el("span", {class: "tick", "aria-hidden": "true"}, "✓"));
    grid.append(tile);
  });
  const cnt = el("span", {class: "mute"}, pickSet.size + " chosen");
  if (!galItems.length) grid.append(el("div", {class: "mute"}, alb ? "Nothing in this gallery yet. Press Add photos and videos." : all.length ? "Nothing of that kind yet." : "No photos or videos yet. Add some under Settings > Files."));
  const chips = el("div", {class: "chips", style: "margin-top:10px"}, chip("all", "All", all.length), chip("photos", "Photos", nP), chip("videos", "Videos", nV));
  albums.forEach(a => chips.append(chip("album:" + a.id, a.name, all.filter(f => a.items.includes(f.name)).length)));
  chips.append(el("button", {class: "chip add", type: "button", onclick: () => { newGallery = !newGallery; renderMedia(); }}, "＋ New gallery"));
  const kids = [el("div", {class: "row", style: "justify-content:space-between;gap:10px;flex-wrap:wrap"}, el("strong", {}, "Gallery"), el("span", {class: "mute"}, nP + " photos · " + nV + " videos"),
    (alb ? inAlb : all).some(f => IMG.test(f.name)) ? el("button", {class: "l", onclick: () => startFrame(alb ? inAlb.map(f => f.name) : undefined)}, "▶ Slideshow") : ""), chips];
  if (newGallery) {
    const inp = el("input", {type: "text", maxlength: "40", placeholder: "Gallery name, e.g. Summer 2026", "aria-label": "Gallery name", required: ""});
    kids.push(el("form", {class: "row", style: "margin-top:10px", onsubmit: async e => {
      e.preventDefault(); const name = inp.value.trim().replace(/\s+/g, " "); if (!name) return;
      const id = uid(); await saveAlbums(a => { a.push({id, name, items: []}); }); newGallery = false; go("album:" + id);
    }}, inp, el("button", {class: "p"}, "Create"), el("button", {class: "l", type: "button", onclick: () => { newGallery = false; renderMedia(); }}, "Cancel")));
    setTimeout(() => inp.focus(), 0);
  }
  if (alb && !picking) {
    const head = el("div", {class: "row albhead", style: "margin-top:12px;gap:8px;flex-wrap:wrap"});
    if (renaming) {
      const inp = el("input", {type: "text", value: alb.name, maxlength: "40", "aria-label": "Gallery name", required: ""});
      head.append(el("form", {class: "row", style: "flex:1", onsubmit: async e => { e.preventDefault(); const n = inp.value.trim().replace(/\s+/g, " "); if (!n) return; await saveAlbums(a => { const x = a.find(y => y.id === alb.id); if (x) x.name = n; }); renaming = false; renderMedia(); }}, inp, el("button", {class: "p"}, "Save"), el("button", {class: "l", type: "button", onclick: () => { renaming = false; renderMedia(); }}, "Cancel")));
    } else head.append(el("strong", {class: "grow"}, alb.name), el("button", {class: "p", type: "button", onclick: () => { picking = alb.id; renderMedia(); }}, "＋ Add photos and videos"),
      el("button", {class: "l", type: "button", onclick: () => { renaming = true; renderMedia(); }}, "Rename"),
      el("button", {class: "l", type: "button", onclick: e => famShareAlbum(alb, e.target.closest(".card"))}, "Share with a home"),
      el("button", {class: "l", type: "button", onclick: async () => {
        if (!confirm(`Delete the gallery "${alb.name}"? The photos and videos themselves stay in HomeDrop.`)) return;
        const gone = copyOf(alb), at = albums.findIndex(x => x.id === alb.id);
        await saveAlbums(a => { const k = a.findIndex(x => x.id === alb.id); if (k >= 0) a.splice(k, 1); }); go("all");
        toast("Deleted gallery " + gone.name, "Undo", async () => { await saveAlbums(a => { if (!a.some(x => x.id === gone.id)) a.splice(Math.min(at, a.length), 0, gone); }); go("album:" + gone.id); });
      }}, "Delete gallery"));
    kids.push(head);
  }
  if (picking && alb) kids.push(el("div", {class: "row pickbar", style: "margin-top:12px;gap:10px;flex-wrap:wrap"}, el("strong", {class: "grow"}, "Choose for " + alb.name), cnt,
    el("button", {class: "p", type: "button", onclick: async () => { const keep = [...pickSet]; await saveAlbums(a => { const x = a.find(y => y.id === alb.id); if (x) x.items = keep; }); picking = null; renderMedia(); toast("Saved " + keep.length + " in " + alb.name); }}, "Done"),
    el("button", {class: "l", type: "button", onclick: () => { picking = null; renderMedia(); }}, "Cancel")));
  kids.push(grid);
  root.append(el("div", {class: "card"}, ...kids));
  makeThumbs();
}
const copyOf = o => JSON.parse(JSON.stringify(o));
function openLb(i) {
  if (i < 0 || i >= galItems.length) return;
  lbIdx = i; const f = galItems[i];
  $("#lb").hidden = false; document.body.style.overflow = "hidden";
  const img = $("#lbi"), vid = $("#lbv");
  vid.pause(); vid.removeAttribute("src"); vid.hidden = true;
  if (isVid(f.name)) {
    img.style.display = "none"; img.removeAttribute("src");
    vid.hidden = false; vid.src = fileUrl(f.name); vid.onerror = () => { $("#lbt").textContent = f.name + ": this device can't play this video. Use Download."; }; vid.play().catch(() => {});
  } else {
    img.style.display = ""; img.onerror = () => { img.style.display = "none"; $("#lbt").textContent = f.name + ": this device can't preview this format. Use Download."; };
    img.src = fileUrl(f.name);
  }
  lbAlbums(f);
  $("#lbdel").hidden = !lbCanDelete;
  $("#lbbg").hidden = /\.(heic|heif)$/i.test(f.name);
  $("#lbt").textContent = f.name + " · " + human(f.size) + " · " + new Date(f.mtime * 1000).toLocaleDateString();
  const dl = $("#lbd"); dl.href = fileUrl(f.name); dl.setAttribute("download", f.name);
  $("#lbp").style.visibility = i > 0 ? "" : "hidden"; $("#lbn").style.visibility = i < galItems.length - 1 ? "" : "hidden";
}
function closeLb() { $("#lb").hidden = true; $("#lbi").removeAttribute("src"); const v = $("#lbv"); v.pause(); v.removeAttribute("src"); v.hidden = true; document.body.style.overflow = ""; lbIdx = -1; }
/* lightbox: put this photo or video in one of your galleries, or take it out of the one you are looking at */
function lbAlbums(f) {
  const sel = $("#lbalb"), rm = $("#lbrm"), here = curAlbum();
  sel.replaceChildren(el("option", {value: ""}, albums.length ? "Add to gallery…" : "No galleries yet"));
  albums.forEach(a => sel.append(el("option", {value: a.id}, (a.items.includes(f.name) ? "✓ " : "") + a.name)));
  sel.hidden = !albums.length || lbCanDelete; rm.hidden = !here || lbCanDelete || !here.items.includes(f.name);
}
$("#lbalb").onchange = async e => {
  const id = e.target.value, f = galItems[lbIdx]; if (!id || !f) return;
  const a = albumOf(id); if (!a) return;
  if (a.items.includes(f.name)) { toast(f.name + " is already in " + a.name); lbAlbums(f); return; }
  await saveAlbums(l => { const x = l.find(y => y.id === id); if (x && !x.items.includes(f.name)) x.items.push(f.name); });
  toast("Added to " + a.name); lbAlbums(f);
};
$("#lbrm").onclick = async () => {
  const here = curAlbum(), f = galItems[lbIdx]; if (!here || !f) return;
  await saveAlbums(l => { const x = l.find(y => y.id === here.id); if (x) x.items = x.items.filter(n => n !== f.name); });
  toast("Removed from " + here.name); closeLb(); renderMedia();
};
$("#lbx").onclick = closeLb;
$("#lbbg").onclick = () => { const f = galItems[lbIdx]; if (f) setBackground(f.name); };
$("#lbp").onclick = () => openLb(lbIdx - 1);
$("#lbn").onclick = () => openLb(lbIdx + 1);
$("#lb").addEventListener("click", e => { if (e.target.id === "lb") closeLb(); });
document.addEventListener("keydown", e => { if ($("#lb").hidden) return; if (e.key === "Escape") closeLb(); if (e.key === "ArrowLeft") openLb(lbIdx - 1); if (e.key === "ArrowRight") openLb(lbIdx + 1); });
let tx = null;
$("#lb").addEventListener("touchstart", e => { tx = e.touches[0].clientX; }, {passive: true});
$("#lb").addEventListener("touchend", e => { if (tx === null) return; const dx = e.changedTouches[0].clientX - tx; tx = null; if (Math.abs(dx) > 60) openLb(lbIdx + (dx < 0 ? 1 : -1)); });
$("#lbdel").onclick = async () => {
  const f = galItems[lbIdx]; if (!f) return;
  if (!(await trashFile(f.name))) return;
  closeLb(); renderPhotos();
};

/* ---------- weather (Open-Meteo, free, no key; fetched by the browser) ---------- */
const WMO = {0:["Clear","☀️"],1:["Mostly clear","🌤️"],2:["Partly cloudy","⛅"],3:["Overcast","☁️"],45:["Fog","🌫️"],48:["Freezing fog","🌫️"],
  51:["Light drizzle","🌦️"],53:["Drizzle","🌦️"],55:["Heavy drizzle","🌧️"],56:["Freezing drizzle","🌧️"],57:["Freezing drizzle","🌧️"],
  61:["Light rain","🌧️"],63:["Rain","🌧️"],65:["Heavy rain","🌧️"],66:["Freezing rain","🌧️"],67:["Freezing rain","🌧️"],
  71:["Light snow","🌨️"],73:["Snow","❄️"],75:["Heavy snow","❄️"],77:["Snow grains","❄️"],80:["Showers","🌦️"],81:["Showers","🌧️"],82:["Heavy showers","🌧️"],
  85:["Snow showers","🌨️"],86:["Snow showers","🌨️"],95:["Thunderstorm","⛈️"],96:["Thunderstorm, hail","⛈️"],99:["Thunderstorm, hail","⛈️"]};
const wmo = c => WMO[c] || ["Unknown", "❔"];
async function getForecast(cfg) {
  const key = [cfg.lat, cfg.lon, cfg.units].join(","), imp = cfg.units !== "metric";
  let cached = null; try { cached = JSON.parse(localStorage.wx || "null"); } catch {}
  if (cached && cached.key === key && Date.now() - cached.ts < 30 * 60e3) return {...cached, stale: false};
  const q = new URLSearchParams({latitude: cfg.lat, longitude: cfg.lon, timezone: "auto", forecast_days: 7,
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
    temperature_unit: imp ? "fahrenheit" : "celsius", wind_speed_unit: imp ? "mph" : "kmh"});
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch("https://api.open-meteo.com/v1/forecast?" + q, {signal: ctl.signal}); clearTimeout(t);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const data = {key, ts: Date.now(), data: await r.json()};
    try { localStorage.wx = JSON.stringify(data); } catch {}
    return {...data, stale: false};
  } catch (e) {
    if (cached && cached.key === key) return {...cached, stale: true};
    throw new Error("Couldn't reach the forecast service. This device needs internet access.");
  }
}
async function renderWeather() {
  const root = $("#t-weather"); root.replaceChildren();
  let cfg; try { cfg = (await load("weather"))[0]; } catch (e) { err(e.message); return; }
  if (!cfg) return weatherSetup(root);
  const loading = el("div", {class: "mute"}, "Loading forecast…"); root.append(loading);
  let f; try { f = await getForecast(cfg); } catch (e) { loading.remove(); err(e.message); root.append(weatherBar(cfg)); return; }
  loading.remove();
  const d = f.data, c = d.current, dy = d.daily, u = cfg.units === "metric" ? ["°C", "km/h"] : ["°F", "mph"];
  const [cond, em] = wmo(c.weather_code);
  root.append(el("div", {class: "nowbox"},
    el("div", {class: "mute", style: "color:inherit;opacity:.85;font:400 1.05rem var(--disp);letter-spacing:.06em;text-transform:uppercase"}, cfg.name),
    el("div", {style: "display:flex;align-items:center;gap:14px;flex-wrap:wrap"}, el("div", {class: "big"}, Math.round(c.temperature_2m) + "°"), el("div", {}, el("div", {style: "font-size:2.2rem;line-height:1"}, em), el("div", {class: "cond"}, cond))),
    el("div", {class: "meta"}, el("span", {}, "Feels " + Math.round(c.apparent_temperature) + "°"), el("span", {}, "Humidity " + c.relative_humidity_2m + "%"), el("span", {}, "Wind " + Math.round(c.wind_speed_10m) + " " + u[1]),
      el("span", {}, "↑ " + new Date(dy.sunrise[0]).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"})), el("span", {}, "↓ " + new Date(dy.sunset[0]).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"})))));
  const lo = Math.min(...dy.temperature_2m_min), hi = Math.max(...dy.temperature_2m_max), span = Math.max(1, hi - lo);
  const card = el("div", {class: "card"}, el("strong", {}, "7-day forecast"));
  const list = el("div", {style: "margin-top:8px"});
  dy.time.forEach((day, i) => {
    const [t, e] = wmo(dy.weather_code[i]), a = dy.temperature_2m_min[i], b = dy.temperature_2m_max[i], p = dy.precipitation_probability_max[i];
    list.append(el("div", {class: "wk"},
      el("div", {class: "d"}, i === 0 ? "Today" : new Date(day + "T12:00").toLocaleDateString([], {weekday: "short"}), p >= 10 ? el("div", {class: "pop"}, "💧 " + p + "%") : ""),
      el("div", {class: "e", title: t}, e),
      el("div", {class: "c"}, t),
      el("div", {class: "r"}, el("span", {class: "lo"}, Math.round(a) + "°"),
        el("div", {class: "rng"}, el("i", {style: "left:" + ((a - lo) / span * 100) + "%;right:" + (100 - (b - lo) / span * 100) + "%"})), el("span", {}, Math.round(b) + "°"))));
  });
  card.append(list,
    el("div", {class: "mute", style: "margin-top:10px"}, (f.stale ? "⚠ Offline, showing the forecast saved " : "Updated ") + new Date(f.ts).toLocaleString([], {weekday: "short", hour: "numeric", minute: "2-digit"}) + " · Weather data by ",
      el("a", {href: "https://open-meteo.com/", target: "_blank", rel: "noopener noreferrer"}, "Open-Meteo.com")));
  root.append(card, weatherBar(cfg));
}
function weatherBar(cfg) {
  const u = el("button", {class: "l", onclick: async () => { await mutate("weather", a => { a[0].units = a[0].units === "metric" ? "imperial" : "metric"; }); renderWeather(); }}, cfg.units === "metric" ? "Switch to °F" : "Switch to °C");
  const ch = el("button", {class: "l", onclick: () => { const r = $("#t-weather"); r.replaceChildren(); weatherSetup(r); }}, "Change location");
  return el("div", {class: "row", style: "justify-content:center"}, u, ch);
}
function weatherSetup(root) {
  const q = el("input", {type: "text", placeholder: "City or town (e.g. Denver)", maxlength: 60}), hits = el("div", {class: "hits"});
  const form = el("form", {class: "card stack"}, el("strong", {}, "Set home location"),
    el("div", {class: "mute"}, "Pick the place for the forecast. Only a city name is sent to the free Open-Meteo lookup service, from your browser."),
    el("div", {class: "row"}, q, el("button", {class: "p"}, "Search")), hits);
  form.onsubmit = async e => {
    e.preventDefault(); hits.replaceChildren(); if (!q.value.trim()) return;
    try {
      const r = await fetch("https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=" + encodeURIComponent(q.value.trim()));
      const res = (await r.json()).results || [];
      if (!res.length) hits.append(el("div", {class: "mute"}, "No matches. Try just the city name."));
      res.forEach(x => hits.append(el("button", {type: "button", onclick: async () => {
        const cfg = {name: [x.name, x.admin1, x.country_code].filter(Boolean).join(", "), lat: Math.round(x.latitude * 1000) / 1000, lon: Math.round(x.longitude * 1000) / 1000, units: x.country_code === "US" ? "imperial" : "metric"};
        await mutate("weather", a => { a.length = 0; a.push(cfg); }); renderWeather();
      }}, [x.name, x.admin1, x.country].filter(Boolean).join(", "))));
    } catch { err("Couldn't reach the location lookup. This device needs internet access."); }
  };
  root.append(form);
}

/* ---------- notes board ---------- */
/* A note can also be posted on the Today page for a while: at least a day, or a week. */
const DAY_MS = 864e5;
const POST_LEN = {"1d": 1, "1w": 7};
const isPosted = n => !!(n.until && n.until > Date.now());
const untilText = n => new Date(n.until).toLocaleString([], {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});
async function postNote(id, kind) {
  const now = Date.now();
  await mutate("notes", a => { const n = a.find(x => x.id === id); if (!n) return; n.post = kind; n.postedAt = now; n.until = now + POST_LEN[kind] * DAY_MS; });
  renderNotes();
}
async function renderNotes() {
  const root = $("#t-notes");
  let notes = []; try { notes = await load("notes"); } catch (e) { err(e.message); }
  root.replaceChildren();
  const ta = el("textarea", {rows: 3, placeholder: "Leave a note for the household…", maxlength: 1000, style: "width:100%"});
  const sel = el("select", {"aria-label": "Post on the Today page"}, el("option", {value: ""}, "Notes page only"), el("option", {value: "1d"}, "Also post on Today for 1 day"), el("option", {value: "1w"}, "Also post on Today for 1 week"));
  const form = el("form", {class: "card"}, ta, el("div", {class: "row", style: "margin-top:8px;gap:10px;flex-wrap:wrap"}, el("button", {class: "p"}, "Post"), sel));
  form.onsubmit = async e => {
    e.preventDefault(); if (!ta.value.trim()) return;
    const now = Date.now(), k = sel.value, item = {id: uid(), text: ta.value.trim(), ts: now};
    if (k) { item.post = k; item.postedAt = now; item.until = now + POST_LEN[k] * DAY_MS; }
    await mutate("notes", a => { a.unshift(item); }); renderNotes();
  };
  root.append(form);
  notes.forEach(n => {
    const on = isPosted(n);
    const ctl = on
      ? [el("span", {class: "pbadge"}, "On Today until " + untilText(n)), n.post === "1d" ? el("button", {class: "l", onclick: () => postNote(n.id, "1w")}, "Make it 1 week") : ""]
      : [el("button", {class: "l", onclick: () => postNote(n.id, "1d")}, "Post on Today · 1 day"), el("button", {class: "l", onclick: () => postNote(n.id, "1w")}, "· 1 week")];
    root.append(el("div", {class: "card" + (on ? " posted" : "")},
      el("div", {class: "note"}, n.text),
      el("div", {class: "row", style: "justify-content:space-between;gap:6px;flex-wrap:wrap"}, el("span", {class: "mute"}, new Date(n.ts).toLocaleString()),
        el("span", {class: "row", style: "gap:6px;flex-wrap:wrap"}, ...ctl, el("button", {class: "l", onclick: () => removeItem("notes", n.id, "note", renderNotes)}, "Delete")))));
  });
}

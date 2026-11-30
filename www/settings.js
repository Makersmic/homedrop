"use strict";
/* Settings > View (which tabs this screen shows) and Settings > Info (version, updates, household PIN).
   Uses el/load/mutate/toast/show from app.js and the scope helpers from HDTheme (theme-boot.js). */
const SC = window.HDTheme;

/* ---------- View: which tabs are available ---------- */
const HIDEABLE = ["calendar", "gallery", "weather", "shopping", "chores", "recipes", "notes", "family", "sitter", "projects", "photos", "files", "wifi"];
const VIEW = { hidden: [] };
const viewClean = (v) => ({ hidden: Array.isArray(v && v.hidden) ? v.hidden.filter((t) => HIDEABLE.includes(t)) : [] });
const tabHidden = (id) => VIEW.hidden.includes(id);
const viewDevice = () => SC.scopeOf("view") === "device";
function applyView() {
  const hide = (b) => { b.hidden = tabHidden(b.dataset.t); };
  document.querySelectorAll("#tabs button[data-t], #subnav button, #subbar button, #moresheet button[data-t]").forEach(hide);
}
async function viewLoad() {
  if (viewDevice()) { const o = SC.own("view"); if (o) return viewClean(o); }
  return viewClean((await load("view"))[0]);
}
async function viewSave(v) {
  if (viewDevice()) SC.setOwn("view", v); else { await mutate("view", () => [v]); try { localStorage.setItem("hd.view", JSON.stringify(v)); } catch { /* private mode */ } }
}
async function viewSync() {
  try {
    VIEW.hidden = (await viewLoad()).hidden;
    if (!viewDevice()) try { localStorage.setItem("hd.view", JSON.stringify(VIEW)); } catch { /* ignore */ }
    applyView(); if (tabHidden(curTab)) show("today");
  } catch { /* offline: keep what is showing */ }
}
(function firstPaint() {           // use the last known choice straight away so hidden tabs do not flash
  try { const raw = viewDevice() ? localStorage.getItem("hd.own.view") : localStorage.getItem("hd.view"); if (raw) VIEW.hidden = viewClean(JSON.parse(raw)).hidden; } catch { /* ignore */ }
  applyView();
})();
viewSync();
setInterval(viewSync, 60000);

const scopeSeg = (kind, after) => {
  const b = (v, label) => el("button", { type: "button", role: "radio", "aria-checked": String(SC.scopeOf(kind) === v), class: "segb", onclick: async () => {
    if (SC.scopeOf(kind) === v) return;
    if (v === "device") { SC.setOwn(kind, kind === "view" ? { hidden: VIEW.hidden } : SC.own(kind)); SC.setScope(kind, "device"); } else SC.setScope(kind, "all");
    await after();
  } }, label);
  return el("div", { class: "seg", role: "radiogroup", "aria-label": "Where this applies" }, b("all", "Every screen"), b("device", "This device only"));
};

const VIEW_ROWS = [["calendar", "Calendar"], ["gallery", "Gallery"], ["weather", "Weather"], ["shopping", "Shopping"], ["chores", "Chores"], ["recipes", "Recipes"], ["notes", "Notes"], ["family", "Family"], ["sitter", "Babysitter"], ["projects", "Projects"]];
const VIEW_SET = [["photos", "Photos"], ["files", "Files"], ["wifi", "WiFi"]];
async function renderView() {
  const root = $("#t-view");
  const row = ([id, label]) => {
    const c = el("input", { type: "checkbox", id: "vw-" + id, ...(tabHidden(id) ? {} : { checked: "" }) });
    c.onchange = async () => {
      const next = { hidden: c.checked ? VIEW.hidden.filter((t) => t !== id) : [...new Set([...VIEW.hidden, id])] };
      try { await viewSave(next); VIEW.hidden = next.hidden; applyView(); } catch { c.checked = !c.checked; }
    };
    return el("label", { class: "vrow", for: "vw-" + id }, c, el("span", {}, label));
  };
  const fixed = (label) => el("label", { class: "vrow fixed" }, el("input", { type: "checkbox", checked: "", disabled: "" }), el("span", {}, label), el("em", {}, "always on"));
  const dev = viewDevice();
  root.replaceChildren(
    el("div", { class: "card" }, el("strong", {}, "View"),
      el("div", { class: "mute" }, "Choose which tabs show. A hidden tab is only tucked away: nothing in it is deleted, and you can bring it back here at any time."),
      el("strong", { style: "display:block;margin-top:14px" }, "Use these settings on"),
      scopeSeg("view", async () => { await viewSync(); renderView(); }),
      el("div", { class: "mute" }, dev ? "This phone or computer has its own list of tabs. Everyone else keeps the household list." : "Everyone, including the TV, sees the same tabs. Choose This device only to change just this screen.")),
    el("div", { class: "card" }, el("strong", {}, "Main tabs"), el("div", { class: "vlist" }, fixed("Today"), ...VIEW_ROWS.map(row), fixed("Settings"))),
    el("div", { class: "card" }, el("strong", {}, "Inside Settings"), el("div", { class: "vlist" }, fixed("Theme"), fixed("View"), ...VIEW_SET.map(row), fixed("Info"))),
    el("div", { class: "row" }, el("button", { class: "l", type: "button", onclick: async () => { await viewSave({ hidden: [] }); VIEW.hidden = []; applyView(); renderView(); } }, "Show every tab")));
}

/* ---------- Info: version, updates, PIN ---------- */
const UP = { s: null, busy: false, file: null, msg: null, pollId: null };
async function upApi(path, body, method) {
  const go = (pin) => fetch("api/update/" + path, { method: method || "POST", headers: { ...H, ...(pin ? { "X-Pin": pin } : {}), "Content-Type": body instanceof Blob ? "application/octet-stream" : "application/json" }, ...(method === "GET" ? {} : { body: body instanceof Blob ? body : JSON.stringify(body || {}) }), cache: "no-store" });
  let r = await go();
  if (r.status === 401) { const p = askPin(); if (!p) throw new Error("A PIN is needed for this."); r = await go(p); if (r.status === 401) { delete H["X-Pin"]; try { delete localStorage.pin; } catch { /* ignore */ } throw new Error("That PIN is not right."); } }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "That did not work (" + r.status + ").");
  return j;
}
const ago = (t) => { if (!t) return "never"; const m = Math.round((Date.now() / 1000 - t) / 60); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : new Date(t * 1000).toLocaleDateString(); };
function upSay(text, bad) { UP.msg = { text, bad }; const m = $("#up-msg"); if (m) { m.textContent = text; m.className = "msg" + (bad ? " bad" : ""); m.hidden = false; } }

async function renderAbout() {
  const root = $("#t-info");
  try { UP.s = await upApi("status", null, "GET"); } catch (e) { root.replaceChildren(el("div", { class: "card" }, el("strong", {}, "Info"), el("p", { class: "msg bad" }, "Could not read the version. Is the server running?"))); return; }
  drawAbout();
}

function drawAbout() {
  const s = UP.s, root = $("#t-info"), kids = [];
  /* version card */
  const state = s.error ? ["warn", "Could not check: " + s.error] : !s.latest ? ["", "Not checked yet. Press Check now."] : s.newer ? ["new", `Version ${s.latest} is available.`] : ["ok", "You have the newest version."];
  kids.push(el("div", { class: "card" }, el("strong", {}, "HomeDrop"),
    el("div", { class: "verbig" }, "Version " + s.version),
    el("div", { class: "verstate " + state[0], role: "status" }, state[1]),
    el("div", { class: "mute" }, "Last checked " + ago(s.checked) + " · releases come from github.com/" + s.repo),
    el("div", { class: "row", style: "margin-top:10px;gap:8px;flex-wrap:wrap" },
      el("button", { class: "p", type: "button", id: "up-check", onclick: async (e) => { e.target.disabled = true; e.target.textContent = "Checking…"; try { UP.s = await upApi("check", {}); } catch (x) { upSay(x.message, true); } drawAbout(); } }, "Check now"),
      s.page && s.newer ? el("a", { class: "l", href: s.page, target: "_blank", rel: "noopener noreferrer" }, "See what changed ↗") : ""),
    s.newer && s.notes ? el("details", { class: "mgr", open: "" }, el("summary", {}, "What is new in " + s.latest), el("pre", { class: "notes" }, s.notes)) : "",
    s.last ? el("div", { class: "mute", style: "margin-top:8px" }, `Last update: ${s.last.from} → ${s.last.to}, ${ago(s.last.at)}.`) : ""));

  /* update card */
  const upd = [el("strong", {}, "Update")];
  if (!s.canUpdate) {
    upd.push(el("p", { class: "warn" }, s.why || "Updates are off."));
    if (!s.pinSet && !s.dev) upd.push(el("div", { class: "mute" }, "Set the PIN in the card below, then come back here."));
  }
  if (s.canUpdate && s.newer) upd.push(el("div", { class: "row", style: "gap:8px;margin-top:8px;flex-wrap:wrap" },
    el("button", { class: "p", type: "button", id: "up-now", onclick: () => doUpdate("latest", `Install HomeDrop ${s.latest} now? HomeDrop restarts for a few seconds. Your photos, files, calendar and settings are not touched, and you can go back afterwards.`) }, "Update now to " + s.latest)));
  const auto = el("input", { type: "checkbox", id: "up-auto", ...(s.auto ? { checked: "" } : {}), ...(s.canUpdate ? {} : { disabled: "" }) });
  auto.onchange = async () => { try { UP.s = await upApi("auto", { on: auto.checked }); upSay(auto.checked ? "Automatic updates are on. HomeDrop looks once a day and installs a newer version between 2 and 5 in the morning." : "Automatic updates are off."); } catch (e) { upSay(e.message, true); auto.checked = !auto.checked; } };
  upd.push(el("label", { class: "opt", style: "color:var(--ink)", for: "up-auto" }, auto, "Update automatically"));
  upd.push(el("div", { class: "mute" }, "Looks once a day and installs a newer version overnight, between 2 and 5. HomeDrop restarts for a few seconds."));

  /* drop an update file */
  const pick = el("input", { type: "file", accept: ".gz,.tgz,.zip,application/gzip,application/zip", hidden: "" });
  const drop = el("div", { class: "drop updrop", tabindex: "0", role: "button", "aria-label": "Drop an update file here, or press Enter to choose one" }, s.canUpdate ? "Drop an update file here, or tap to choose" : "Updates are off");
  const take = (f) => { if (f && s.canUpdate) inspectFile(f); };
  if (s.canUpdate) {
    drop.onclick = () => pick.click();
    drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick.click(); } };
    pick.onchange = () => { take(pick.files[0]); pick.value = ""; };
    ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => take(e.dataTransfer.files[0]));
  } else drop.style.opacity = ".5";
  upd.push(el("strong", { style: "display:block;margin-top:16px;font-size:1.15rem" }, "Update from a file"),
    el("div", { class: "mute" }, "Download the update file (a .tar.gz or .zip) from the HomeDrop releases page, then drop it here. Use this when this computer has no internet or you would rather choose the version yourself."),
    drop, pick);
  if (UP.file) upd.push(el("div", { class: "upfile", role: "status" },
    el("div", {}, el("strong", { style: "font-size:1.2rem" }, "HomeDrop " + UP.file.version), el("span", { class: "mute" }, "  " + UP.file.files + " files · your version is " + UP.file.current)),
    el("div", { class: UP.file.newer ? "verstate new" : "verstate warn" }, UP.file.newer ? "This is newer than yours." : UP.file.same ? "This is the same version you already have. Installing it again repairs any damaged program file." : "This is OLDER than yours. Only install it if you mean to go back."),
    el("div", { class: "row", style: "gap:8px;margin-top:8px" },
      el("button", { class: "p", type: "button", onclick: () => doUpdate("upload", `Install HomeDrop ${UP.file.version} from the file? HomeDrop restarts for a few seconds. Your photos, files, calendar and settings are not touched.`) }, "Install " + UP.file.version),
      el("button", { class: "l", type: "button", onclick: () => { UP.file = null; drawAbout(); } }, "Cancel"))));
  if (s.previous && s.canUpdate) upd.push(el("div", { class: "row", style: "margin-top:14px;gap:8px;flex-wrap:wrap" },
    el("button", { class: "l", type: "button", onclick: () => doUpdate("previous", `Go back to HomeDrop ${s.previous}? HomeDrop restarts for a few seconds.`) }, "↩ Go back to " + s.previous),
    el("span", { class: "mute" }, "HomeDrop keeps a copy of the version it replaced.")));
  upd.push(el("p", { id: "up-msg", class: "msg" + (UP.msg && UP.msg.bad ? " bad" : ""), role: "status", ...(UP.msg ? {} : { hidden: "" }) }, UP.msg ? UP.msg.text : ""));
  kids.push(el("div", { class: "card", id: "up-card" }, ...upd));

  /* PIN card */
  const np = el("input", { type: "password", id: "pin-new", autocomplete: "new-password", inputmode: "text", minlength: "4", maxlength: "32", placeholder: s.pinSet ? "New PIN (4 to 32 letters or digits)" : "Choose a PIN (4 to 32 letters or digits)", "aria-label": "PIN" });
  const savePin = async (val) => {
    try { await upApi("pin", { new: val }); if (val) { H["X-Pin"] = val; try { localStorage.pin = val; } catch { /* ignore */ } } else { delete H["X-Pin"]; try { delete localStorage.pin; } catch { /* ignore */ } }
      UP.msg = null; toast(val ? "PIN saved. Other phones are asked for it the first time they make a change." : "PIN removed"); renderAbout(); }
    catch (e) { upSay(e.message, true); }
  };
  kids.push(el("div", { class: "card" }, el("strong", {}, "Household PIN"),
    el("div", { class: "mute" }, s.pinSet ? "A PIN is set. Changes (and updates) need it; looking at things does not." : "No PIN is set, so anyone on your Wi-Fi can change things. A PIN is needed before HomeDrop will update itself, because an update replaces its program files."),
    el("form", { class: "row", style: "margin-top:10px", onsubmit: (e) => { e.preventDefault(); if (np.value) savePin(np.value.trim()); } }, np, el("button", { class: "p" }, s.pinSet ? "Change PIN" : "Set PIN"),
      s.pinSet ? el("button", { class: "l", type: "button", onclick: () => { if (confirm("Remove the PIN? Anyone on your network could change things, and automatic updates stop.")) savePin(""); } }, "Remove PIN") : "")));
  root.replaceChildren(...kids);
}

async function inspectFile(f) {
  UP.file = null; UP.msg = null;
  upSay("Reading " + f.name + "…");
  try { UP.file = await upApi("upload?name=" + encodeURIComponent(f.name), f); UP.msg = null; drawAbout(); }
  catch (e) { drawAbout(); upSay(e.message, true); }
}

async function doUpdate(source, question) {
  if (!confirm(question)) return;
  const from = UP.s.version;
  try {
    upSay("Installing… please keep this page open.");
    document.querySelectorAll("#up-card button").forEach((b) => (b.disabled = true));
    const r = await upApi("apply", { source });
    upSay(`Installed ${r.version}. HomeDrop is restarting…`);
    let tries = 0;
    clearInterval(UP.pollId);
    UP.pollId = setInterval(async () => {
      tries++;
      try {
        const s = await (await fetch("api/update/status", { headers: H, cache: "no-store" })).json();
        if (s.version === r.version) { clearInterval(UP.pollId); upSay("Updated to " + s.version + ". Reloading…"); setTimeout(() => location.reload(), 800); }
      } catch { /* still restarting */ }
      if (tries > 40) { clearInterval(UP.pollId); upSay("HomeDrop has not come back yet. Wait a minute and reload the page; if it stays down, see the manual (Going back to an earlier version).", true); }
    }, 1500);
  } catch (e) { UP.file = source === "upload" ? UP.file : null; drawAbout(); upSay(e.message, true); }
}

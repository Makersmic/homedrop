"use strict";
/* HomeDrop features: recurrence, chores rotation, calendar feeds, Today/wall display,
   slideshow, Info (Wi-Fi QR + emergency card), trash view, recipe helpers.
   Loaded after app.js (uses its globals: $, el, load, mutate, toast, ymd, ...). */

/* ---------- recurring events ---------- */
function occurs(e, key) {
  if (e.date === key) return true;
  if (!e.repeat || key < e.date) return false;
  const a = new Date(e.date + "T12:00"), b = new Date(key + "T12:00");
  switch (e.repeat) {
    case "daily": return true;
    case "weekly": return a.getDay() === b.getDay();
    case "monthly": return a.getDate() === b.getDate();
    case "yearly": return a.getDate() === b.getDate() && a.getMonth() === b.getMonth();
  }
  return false;
}
const addDays = (key, n) => { const d = new Date(key + "T12:00"); d.setDate(d.getDate() + n); return ymd(d); };

/* ---------- recurring / rotating chores ---------- */
const dayNum = d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const weekNum = d => Math.floor((dayNum(d) + 3) / 7);              // weeks start on Monday
const periodKey = (c, d = new Date()) => c.every === "daily" ? ymd(d) : c.every === "weekly" ? "w" + weekNum(d) : "";
const choreDone = c => c.every ? c.doneKey === periodKey(c) : !!c.done;
function choreWho(c) {
  if (c.rot && c.rot.length) return c.rot[(c.every === "daily" ? dayNum(new Date()) : weekNum(new Date())) % c.rot.length];
  return c.who;
}
function toggleDone(c, isChore) {
  if (isChore && c.every) c.doneKey = choreDone(c) ? "" : periodKey(c);
  else c.done = !c.done;
}

/* ---------- iCalendar feeds (subscribe from the phone's calendar app) ---------- */
const ICS_COLORS = {orange: "#e8531f", sage: "#a9bf8e", mustard: "#e4a83a", teal: "#1f5f6b", ink: "#1b1b1b", rose: "#d9667a"};
const icsEsc = t => String(t).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsFold = line => { const out = []; let l = line; while (l.length > 73) { out.push(l.slice(0, 73)); l = " " + l.slice(73); } out.push(l); return out.join("\r\n"); };
const p2 = n => String(n).padStart(2, "0");
const fmtLocal = d => d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + "T" + p2(d.getHours()) + p2(d.getMinutes()) + "00";
function buildIcs(name, events, cals, cal) {
  const first = cals[0].id, stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const calOf = e => cals.find(c => c.id === (e.cal || first)) || cals[0];
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HomeDrop//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:" + icsEsc(name), "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"];
  if (cal) L.push("X-APPLE-CALENDAR-COLOR:" + (ICS_COLORS[cal.color] || "#e8531f"));
  const RR = {daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY", yearly: "YEARLY"};
  for (const e of events) {
    L.push("BEGIN:VEVENT", "UID:" + e.id + "@homedrop", "DTSTAMP:" + stamp + "Z");
    if (e.time) {
      const s = new Date(e.date + "T" + e.time), en = new Date(s.getTime() + 36e5);
      L.push("DTSTART:" + fmtLocal(s), "DTEND:" + fmtLocal(en));
    } else L.push("DTSTART;VALUE=DATE:" + e.date.replace(/-/g, ""), "DTEND;VALUE=DATE:" + addDays(e.date, 1).replace(/-/g, ""));
    L.push("SUMMARY:" + icsEsc(e.title));
    if (e.who) L.push("DESCRIPTION:" + icsEsc("Who: " + e.who));
    L.push("CATEGORIES:" + icsEsc(calOf(e).name));
    if (RR[e.repeat]) L.push("RRULE:FREQ=" + RR[e.repeat]);
    L.push("END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(icsFold).join("\r\n") + "\r\n";
}
let icsT;
function noteChanged(name) { if (name === "calendar" || name === "calendars") { clearTimeout(icsT); icsT = setTimeout(syncIcs, 1500); } }
async function syncIcs() {
  try {
    const [cals, evs] = await Promise.all([load("calendars"), load("calendar")]);
    if (!cals.length) return;
    const first = cals[0].id;
    const put = (id, text) => fetch("cgi-bin/api?a=putics&cal=" + encodeURIComponent(id), {method: "POST", headers: H, body: text});
    await put("all", buildIcs("HomeDrop", evs, cals, null));
    for (const c of cals) await put(c.id, buildIcs("HomeDrop: " + c.name, evs.filter(e => (e.cal || first) === c.id), cals, c));
  } catch {}
}
function copyText(t) {
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(() => toast("✓ Link copied"), () => prompt("Copy this link:", t));
  else prompt("Copy this link:", t);   // plain-HTTP pages can't use the clipboard API
}
function renderSubscribe(cals) {
  const box = $("#subbox"); box.replaceChildren();
  const row = (label, id) => el("li", {},
    el("div", {class: "grow"}, label),
    el("a", {class: "l", href: "webcal://" + location.host + "/cgi-bin/api?a=ics&cal=" + encodeURIComponent(id)}, "Subscribe"),
    el("button", {class: "l", onclick: () => copyText(location.origin + "/cgi-bin/api?a=ics&cal=" + encodeURIComponent(id))}, "Copy link"));
  box.append(
    el("p", {class: "mute"}, "iPhone: tap Subscribe, then Subscribe again. Android or others: Copy link and add it as a calendar subscription (for example with the ICSx5 app). Phones refresh these about hourly while on your home network."),
    el("ul", {class: "list"}, row("Everything", "all"), ...cals.map(c => row(c.name, c.id))),
    el("button", {class: "l", onclick: async () => { await syncIcs(); toast("✓ Calendar feeds refreshed"); }}, "Refresh feeds now"));
  try { if (!sessionStorage.icsSynced) { sessionStorage.icsSynced = "1"; syncIcs(); } } catch {}
}

/* ---------- Trash (Files tab) ---------- */
async function renderTrash() {
  const card = $("#trashcard"); let d;
  try { d = await (await fetch("cgi-bin/api?a=trash", {cache: "no-store"})).json(); } catch { return; }
  if (!d.items || !d.items.length) { card.hidden = true; return; }
  card.hidden = false; card.replaceChildren();
  const post = (q) => fetch("cgi-bin/api?" + q, {method: "POST", headers: H});
  const ul = el("ul", {class: "list"});
  d.items.sort((a, b) => b.deleted - a.deleted).forEach(i => {
    const left = Math.max(0, 30 - Math.floor((Date.now() / 1000 - i.deleted) / 86400));
    ul.append(el("li", {},
      el("div", {class: "grow"}, i.name, el("div", {class: "mute"}, human(i.size) + " · " + left + " days left")),
      el("button", {class: "l", onclick: async () => { await post("a=restore&id=" + encodeURIComponent(i.id)); loadFiles(); stats(); }}, "Restore"),
      el("button", {class: "l", onclick: async () => { if (!confirm("Delete " + i.name + " forever?")) return; await post("a=purge&id=" + encodeURIComponent(i.id)); loadFiles(); stats(); }}, "Delete forever")));
  });
  card.append(el("div", {class: "row", style: "justify-content:space-between"}, el("strong", {}, "Trash · " + d.items.length),
    el("button", {class: "l", onclick: async () => { if (!confirm("Permanently delete everything in the Trash?")) return; await post("a=emptytrash"); loadFiles(); stats(); }}, "Empty Trash")),
    el("div", {class: "mute"}, "Deleted files wait here for 30 days."), ul);
}

/* ---------- recipe helpers ---------- */
function recipeActions(r) {
  const row = el("div", {class: "row", style: "margin-top:12px"});
  if (r.ingredients) row.append(el("button", {class: "p", onclick: () => ingredientsToShopping(r)}, "🛒 To shopping list"));
  const dt = el("input", {type: "date", value: ymd(new Date()), "aria-label": "Meal date"});
  row.append(dt, el("button", {class: "p", onclick: () => planMeal(r, dt.value)}, "📅 Plan meal"));
  return row;
}
async function ingredientsToShopping(r) {
  const lines = r.ingredients.split("\n").map(x => x.replace(/^[-*•]\s*/, "").trim()).filter(Boolean);
  let added = 0;
  await mutate("shopping", a => {
    added = 0;
    const have = new Set(a.filter(x => !x.done).map(x => x.text.toLowerCase()));
    lines.forEach(t => { if (!have.has(t.toLowerCase())) { a.push({id: uid(), text: t.slice(0, 80), who: "", done: false}); have.add(t.toLowerCase()); added++; } });
  });
  toast(added ? "✓ " + added + " item" + (added > 1 ? "s" : "") + " added to Shopping" : "Everything is already on the list");
}
async function planMeal(r, date) {
  if (!date) return;
  await loadCals();                                   // make sure the default calendar exists first
  let id;
  await mutate("calendars", a => { let m = a.find(c => c.name.toLowerCase() === "meals"); if (!m) { m = {id: "meals", name: "Meals", color: "sage"}; a.push(m); } id = m.id; });
  await mutate("calendar", a => { a.push({id: uid(), date, title: r.title, cal: id, time: "", who: "", repeat: "", recipe: r.id}); });
  toast("✓ Planned for " + new Date(date + "T12:00").toLocaleDateString([], {weekday: "long", month: "short", day: "numeric"}));
}

/* ---------- Today (home) + wall display ---------- */
let kioskT = null;
const clockText = () => new Date().toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
async function renderToday() {
  const root = $("#t-today");
  let d, notes, fam;
  try { [d, notes, fam] = await Promise.all([fetch("cgi-bin/api?a=summary", {cache: "no-store"}).then(r => r.json()), load("notes"), fetch("api/circle", {headers: H, cache: "no-store"}).then(r => r.ok ? r.json() : null).catch(() => null)]); }
  catch (e) { err(e.message); return; }
  const cals = d.calendars, first = cals[0] && cals[0].id;
  const calOf = e => cals.find(c => c.id === (e.cal || first)) || {name: "", color: "orange"};
  const t = ymd(new Date()), tom = addDays(t, 1), now = new Date();
  const evOn = k => d.calendar.filter(e => occurs(e, k)).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  const evRow = e => el("li", {}, el("span", {class: "sw", style: "background:" + COLORS[calOf(e).color]}), el("div", {class: "grow"}, (e.time ? e.time + "  " : "") + e.title, e.who ? el("span", {class: "mute"}, "  · " + e.who) : ""));
  const kids = [];
  const on = id => !(typeof tabHidden === "function" && tabHidden(id));      // Settings > View hides tabs, and their cards here

  kids.push(el("div", {class: "tile hero"},
    el("div", {class: "hd"}, now.toLocaleDateString([], {weekday: "long"})),
    el("div", {class: "hn"}, String(now.getDate())),
    el("div", {class: "hm"}, now.toLocaleDateString([], {month: "long", year: "numeric"})),
    el("div", {class: "hclock", id: "tclock"}, clockText()),
    document.body.classList.contains("kiosk") ? "" : el("button", {class: "l", style: "color:inherit;padding-left:0", onclick: enterKiosk}, "⛶ Wall display")));

  const wx = el("div", {class: "tile wx"}, el("div", {class: "mute", style: "color:inherit"}, "Weather…"));
  if (on("weather")) kids.push(wx);

  const dinner = evOn(t).filter(e => calOf(e).name.toLowerCase() === "meals");
  if (dinner.length && on("calendar")) kids.push(el("div", {class: "tile dinner"}, el("div", {class: "tl"}, "Dinner tonight"), el("div", {class: "tv"}, dinner.map(e => e.title).join(" · "))));

  const today = evOn(t), tomorrow = evOn(tom);
  on("calendar") && kids.push(el("div", {class: "card"}, el("strong", {}, "Today"),
    el("ul", {class: "list"}, ...(today.length ? today.slice(0, 8).map(evRow) : [el("li", {class: "mute"}, "Nothing scheduled.")])),
    tomorrow.length ? el("div", {class: "mute", style: "margin-top:10px"}, "Tomorrow") : "",
    tomorrow.length ? el("ul", {class: "list"}, ...tomorrow.slice(0, 5).map(evRow)) : ""));

  const chores = d.chores, left = chores.filter(c => !choreDone(c));
  on("chores") && kids.push(el("div", {class: "card"}, el("div", {class: "row", style: "justify-content:space-between"}, el("strong", {}, "Chores"), el("span", {class: "mute"}, (chores.length - left.length) + " of " + chores.length + " done")),
    el("ul", {class: "list"}, ...(left.length ? left.slice(0, 8).map(c => el("li", {},
      el("input", {type: "checkbox", "aria-label": c.text, onchange: async () => { await mutate("chores", a => { const x = a.find(y => y.id === c.id); if (x) toggleDone(x, true); }); renderToday(); }}),
      el("div", {class: "grow"}, c.text, choreWho(c) ? el("span", {class: "mute"}, "  · " + choreWho(c)) : ""))) : [el("li", {class: "mute"}, chores.length ? "All done 🎉" : "No chores yet.")]))));

  const buy = d.shopping.filter(x => !x.done);
  on("shopping") && kids.push(el("div", {class: "card"}, el("div", {class: "row", style: "justify-content:space-between"}, el("strong", {}, "Shopping"), el("button", {class: "l", onclick: () => show("shopping")}, buy.length + " to buy →")),
    el("ul", {class: "list"}, ...(buy.length ? buy.slice(0, 6).map(x => el("li", {},
      el("input", {type: "checkbox", "aria-label": x.text, onchange: async () => { await mutate("shopping", a => { const y = a.find(z => z.id === x.id); if (y) y.done = true; }); renderToday(); }}),
      el("div", {class: "grow"}, x.text))) : [el("li", {class: "mute"}, "Nothing needed.")]))));

  const latest = notes.find(n => !isPosted(n));
  if (latest && on("notes")) kids.push(el("div", {class: "card"}, el("strong", {}, "Latest note"), el("div", {class: "note", style: "margin-top:6px"}, latest.text), el("div", {class: "mute"}, new Date(latest.ts).toLocaleString())));

  const posted = notes.filter(isPosted).sort((a, b) => (b.postedAt || b.ts) - (a.postedAt || a.ts));
  if (posted.length) kids.unshift(el("div", {class: "card msgs"}, el("strong", {}, posted.length > 1 ? "Messages" : "Message"),
    ...posted.map(n => el("div", {class: "msg"}, el("div", {class: "mt"}, n.text), el("div", {class: "mute"}, "Posted " + new Date(n.postedAt || n.ts).toLocaleString([], {weekday: "short", hour: "numeric", minute: "2-digit"}) + " · up until " + untilText(n))))));
  const unread = fam && on("family") ? fam.inbox.filter(m => !m.read) : [], rcps = fam && on("family") && on("recipes") ? fam.recipes : [], offs = fam && on("family") && on("gallery") ? fam.offers_in.filter(x => x.state === "offered") : [];
  if ((rcps.length || offs.length) && !unread.length) kids.unshift(el("div", {class: "card msgs famcard"}, el("strong", {}, "From the family"),
    ...rcps.slice(0, 3).map(x => el("div", {class: "msg"}, el("div", {class: "mt"}, "Recipe: " + x.recipe.title), el("div", {class: "mute"}, x.from_name))),
    ...offs.slice(0, 3).map(x => el("div", {class: "msg"}, el("div", {class: "mt"}, "Photos: " + x.name + " (" + x.count + ")"), el("div", {class: "mute"}, x.from_name))),
    el("div", {class: "row", style: "margin-top:10px;gap:8px"}, rcps.length ? el("button", {class: "p", onclick: () => show("recipes")}, "See recipes") : "", offs.length ? el("button", {class: "p", onclick: () => show("family")}, "See photos") : "")));
  if (unread.length) kids.unshift(el("div", {class: "card msgs famcard"}, el("strong", {}, unread.length > 1 ? "From the family" : "From " + unread[0].from_name),
    ...unread.slice(0, 4).map(m => el("div", {class: "msg"}, el("div", {class: "mt"}, m.text), el("div", {class: "mute"}, m.from_name + " · " + new Date(m.ts).toLocaleString([], {weekday: "short", hour: "numeric", minute: "2-digit"})))),
    el("div", {class: "row", style: "margin-top:10px;gap:8px"}, el("button", {class: "p", onclick: () => show("family")}, "Reply"),
      el("button", {class: "l", onclick: async () => { try { await famApi({action: "read", id: "all"}); famBadge(0); renderToday(); } catch {} }}, "Mark read"))));
  root.replaceChildren(el("div", {class: "tgrid"}, ...kids));

  // weather tile fills in separately so the rest of the page never waits on the internet
  (async () => {
    try {
      const cfg = (await load("weather"))[0];
      if (!cfg) { wx.replaceChildren(el("button", {class: "l", style: "color:inherit;padding:0", onclick: () => show("weather")}, "Set up the weather →")); return; }
      const f = await getForecast(cfg), c = f.data.current, dy = f.data.daily, [cond, em] = wmo(c.weather_code);
      wx.replaceChildren(
        el("div", {class: "tl"}, cfg.name),
        el("div", {style: "display:flex;align-items:center;gap:12px"}, el("div", {class: "hn"}, Math.round(c.temperature_2m) + "°"), el("div", {}, el("div", {style: "font-size:2rem;line-height:1"}, em), el("div", {class: "tl"}, cond))),
        el("div", {class: "tl"}, "H " + Math.round(dy.temperature_2m_max[0]) + "°  L " + Math.round(dy.temperature_2m_min[0]) + "°" + (dy.precipitation_probability_max[0] >= 10 ? "  💧 " + dy.precipitation_probability_max[0] + "%" : "")));
    } catch { wx.replaceChildren(el("div", {class: "mute", style: "color:inherit"}, "Weather unavailable (this device may be offline).")); }
  })();
}
function enterKiosk() {
  document.body.classList.add("kiosk"); $("#kioskx").hidden = false;
  show("today");
  try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); } catch {}
  clearInterval(kioskT); kioskT = setInterval(() => { if (curTab === "today") renderToday(); }, 60000);
}
function exitKiosk() {
  document.body.classList.remove("kiosk"); $("#kioskx").hidden = true; clearInterval(kioskT);
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch {}
  if (location.hash === "#kiosk") history.replaceState(null, "", location.pathname);
}
$("#kioskx").onclick = exitKiosk;

/* ---------- photo-frame slideshow ---------- */
const fr = {on: false, timer: null, list: [], i: 0, front: "fb", fails: 0};
async function startFrame(only) {
  let d; try { d = await (await fetch("cgi-bin/api?a=list", {cache: "no-store"})).json(); } catch (e) { err(e.message); return; }
  const imgs = d.files.filter(f => IMG.test(f.name) && (!Array.isArray(only) || only.includes(f.name)));
  if (!imgs.length) return toast("No photos to show yet");
  fr.list = imgs.sort(() => Math.random() - .5); fr.i = 0; fr.fails = 0; fr.on = true; fr.front = "fb";
  $("#fa").classList.remove("on"); $("#fb").classList.remove("on");
  $("#frame").hidden = false; document.body.style.overflow = "hidden";
  try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); } catch {}
  frameNext(); clearInterval(fr.timer); fr.timer = setInterval(frameNext, 9000);
}
function frameNext() {
  if (!fr.on) return;
  const incoming = $(fr.front === "fa" ? "#fb" : "#fa"), outgoing = $(fr.front === "fa" ? "#fa" : "#fb");
  const f = fr.list[fr.i % fr.list.length]; fr.i++;
  const probe = new Image();
  probe.onload = () => { fr.fails = 0; incoming.src = probe.src; incoming.classList.add("on"); outgoing.classList.remove("on"); fr.front = fr.front === "fa" ? "fb" : "fa"; };
  probe.onerror = () => { if (++fr.fails >= fr.list.length) { stopFrame(); toast("These photos can't be shown on this device"); } else frameNext(); };
  probe.src = fileUrl(f.name);
}
function stopFrame() {
  fr.on = false; clearInterval(fr.timer); $("#frame").hidden = true; document.body.style.overflow = "";
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch {}
  if (location.hash === "#frame") history.replaceState(null, "", location.pathname);
}
$("#fx").onclick = stopFrame;
document.addEventListener("keydown", e => { if (e.key === "Escape") { if (fr.on) stopFrame(); else if (document.body.classList.contains("kiosk")) exitKiosk(); } });

/* ---------- Info: Wi-Fi QR + household/emergency facts ---------- */
const wifiEsc = v => String(v).replace(/([\\;,:"])/g, "\\$1");
const SUGGEST = ["Doctor", "Dentist", "Poison control", "School", "Allergies", "Neighbor", "Vet", "Insurance", "Alarm code hint"];
async function renderInfo() {
  const root = $("#t-wifi"); let items;
  try { items = await load("info"); } catch (e) { err(e.message); return; }
  const wifi = items.find(i => i.type === "wifi"), facts = items.filter(i => i.type !== "wifi");
  root.replaceChildren(wifiCard(wifi), factsCard(facts),
    el("div", {class: "row noprint", style: "justify-content:center"}, el("button", {class: "p", onclick: () => window.print()}, "🖨 Print fridge sheet")));
}
function wifiCard(w) {
  if (!w) {
    const ssid = el("input", {type: "text", placeholder: "Wi-Fi name", maxlength: 32, required: ""}), pass = el("input", {type: "text", placeholder: "Wi-Fi password", maxlength: 63, required: ""});
    const form = el("form", {class: "card stack"}, el("strong", {}, "Guest Wi-Fi code"),
      el("div", {class: "mute"}, "Enter the HomeDrop (or home) Wi-Fi once. Guests then scan the QR code to join. Note: the password is stored on this drive and visible on this page to anyone on your network."),
      ssid, pass, el("div", {}, el("button", {class: "p"}, "Create QR code")));
    form.onsubmit = async e => { e.preventDefault(); await mutate("info", a => { a.unshift({id: "wifi", type: "wifi", ssid: ssid.value.trim(), pass: pass.value}); }); renderInfo(); };
    return form;
  }
  const qr = qrcode(0, "M"); qr.addData("WIFI:T:WPA;S:" + wifiEsc(w.ssid) + ";P:" + wifiEsc(w.pass) + ";;"); qr.make();
  const holder = el("div", {class: "qr"}); holder.innerHTML = qr.createSvgTag({cellSize: 5, margin: 4, scalable: true});   // library-generated SVG
  const pw = el("span", {class: "mute"}, "••••••••"); let shown = false;
  return el("div", {class: "card"}, el("strong", {}, "Join our Wi-Fi"),
    el("div", {class: "wifi"}, holder, el("div", {},
      el("div", {class: "hn2"}, w.ssid),
      el("div", {}, "Password: ", pw, el("button", {class: "l noprint", onclick: e => { shown = !shown; pw.textContent = shown ? w.pass : "••••••••"; e.target.textContent = shown ? "Hide" : "Show"; }}, "Show")),
      el("div", {class: "mute"}, "Point a phone camera at the code."),
      el("button", {class: "l noprint", onclick: async () => { if (!confirm("Remove the Wi-Fi code?")) return; await mutate("info", a => a.filter(i => i.type !== "wifi")); renderInfo(); }}, "Remove"))));
}
function factsCard(facts) {
  const ul = el("ul", {class: "list"});
  if (!facts.length) ul.append(el("li", {class: "mute"}, "Add the numbers and notes a babysitter or guest would need."));
  facts.forEach(f => {
    const phone = /^[+\d][\d\s().-]{6,}$/.test(f.value.trim());
    ul.append(el("li", {}, el("div", {class: "grow"}, el("div", {class: "mute"}, f.label), phone ? el("a", {href: "tel:" + f.value.replace(/[^\d+]/g, "")}, f.value) : el("span", {class: "note"}, f.value)),
      el("button", {class: "l noprint", onclick: () => removeItem("info", f.id, f.label, renderInfo)}, "✕")));
  });
  const label = el("input", {type: "text", list: "sug", placeholder: "Label (Doctor, Allergies…)", maxlength: 40, required: ""});
  const value = el("input", {type: "text", placeholder: "Number or details", maxlength: 200, required: ""});
  const dl = el("datalist", {id: "sug"}, ...SUGGEST.map(s => el("option", {value: s})));
  const form = el("form", {class: "row noprint", style: "margin-top:8px"}, label, value, dl, el("button", {class: "p"}, "Add"));
  form.onsubmit = async e => { e.preventDefault(); const item = {id: uid(), label: label.value.trim(), value: value.value.trim()}; await mutate("info", a => { a.push(item); }); renderInfo(); };
  return el("div", {class: "card"}, el("strong", {}, "Household info"), ul, form);
}

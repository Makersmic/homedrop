"use strict";
/* The Babysitter page (parents' side). You fill it in, then hand over the phone in "Sitter view", print it, or send the
   separate sitter link (a web address that shows only this page and lets the sitter tick the checklist).
   Kept in store "sitter" (one object):
   { visit:{when,where,back,note}, checks:[{id,text,done,doneAt}], numbers:[{id,label,number}], kids:[{id,name,age,bedtime,medical,notes}],
     rules:[{id,text}], times:[{id,time,what}], meals:[{id,when,what}], extras:[{id,title,text}] }
   The read-only layout itself is in sitter-view.js (shared with the sitter link page). */
let sitterView = false, editingKid = null;
const SIT_LISTS = ["checks", "numbers", "kids", "rules", "times", "meals", "extras"];

const sitSave = fn => mutate("sitter", a => {
  if (!a.length) a.push({});
  const s = a[0];
  SIT_LISTS.forEach(k => { s[k] = s[k] || []; });
  s.visit = s.visit || {};
  fn(s);
});

/* delete with Undo (these lists live inside one object, so removeItem() does not apply) */
async function sitDelete(key, id, label) {
  let removed = null, idx = -1;
  await sitSave(s => { idx = s[key].findIndex(x => x.id === id); if (idx >= 0) removed = s[key].splice(idx, 1)[0]; });
  if (!removed) return;
  renderSitter();
  toast("Removed " + label, "Undo", async () => { await sitSave(s => { if (!s[key].some(x => x.id === removed.id)) s[key].splice(Math.min(idx, s[key].length), 0, removed); }); renderSitter(); });
}
async function sitMove(key, id, dir) {
  await sitSave(s => { const i = s[key].findIndex(x => x.id === id), j = i + dir; if (i < 0 || j < 0 || j >= s[key].length) return; [s[key][i], s[key][j]] = [s[key][j], s[key][i]]; });
  renderSitter();
}
async function sitTick(id, done) {
  await sitSave(s => { const c = s.checks.find(x => x.id === id); if (c) { c.done = done; c.doneAt = done ? Date.now() : null; } });
  renderSitter();
}

/* dinner etc. from the Meals calendar for today and the next two days (added as ordinary lines you can edit) */
async function sitMealsFromCalendar() {
  const [cals, evs] = await Promise.all([loadCals(), load("calendar")]);
  const ids = cals.filter(c => c.name.trim().toLowerCase() === "meals").map(c => c.id);
  if (!ids.length) return [];
  const first = cals[0].id, out = [];
  for (let d = 0; d < 3; d++) {
    const key = addDays(ymd(new Date()), d);
    const day = evs.filter(e => ids.includes(e.cal || first) && occurs(e, key)).map(e => e.title);
    if (day.length) out.push([d === 0 ? "Today" : d === 1 ? "Tomorrow" : new Date(key + "T12:00").toLocaleDateString([], {weekday: "long"}), day.join(" · ")]);
  }
  return out;
}

/* ---- the sitter link (server keeps the secret; see homedrop-server.py /api/sitterlink) ---- */
async function linkApi(method, body) {
  const go = pin => fetch("api/sitterlink", {method, cache: "no-store", headers: {...H, ...(pin ? {"X-Pin": pin} : {}), "Content-Type": "application/json"}, body: body ? JSON.stringify(body) : undefined});
  let r = await go();
  if (r.status === 401) { const p = askPin(); if (p) r = await go(p); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Could not reach the server");
  return j;
}
const linkUrl = t => location.origin + "/s/" + t + "/";
function linkCard(link) {
  const card = el("div", {class: "card editctl noprint sit-link"}, el("strong", {}, "Sitter link"));
  const note = el("div", {class: "mute", style: "margin-top:6px"}, "A web address you can text to the sitter. It shows only this page and lets them tick the checklist, nothing else in HomeDrop. Anyone with the link can use it, so turn it off when the evening is over. Anyone on your home Wi-Fi can still open HomeDrop itself, so put sitters on a guest network if that matters.");
  if (link && link.active) {
    const url = linkUrl(link.token);
    const inp = el("input", {type: "text", readonly: "", value: url, "aria-label": "Sitter link", onclick: e => e.target.select()});
    const holder = el("div", {class: "qr", hidden: ""});
    const qr = qrcode(0, "M"); qr.addData(url); qr.make(); holder.innerHTML = qr.createSvgTag({cellSize: 5, margin: 4, scalable: true});   // library-generated SVG
    card.append(
      el("div", {class: "row", style: "margin-top:8px;gap:8px;flex-wrap:wrap"}, inp,
        el("button", {class: "p", type: "button", onclick: async () => { try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch { inp.select(); toast("Press Ctrl+C to copy"); } }}, "Copy"),
        el("button", {class: "l", type: "button", onclick: () => { holder.hidden = !holder.hidden; }}, "QR code")),
      holder,
      el("div", {style: "margin-top:6px"}, link.expires ? "Works until " + new Date(link.expires).toLocaleString([], {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"}) : "Works until you turn it off."),
      el("div", {class: "row", style: "margin-top:8px;gap:8px;flex-wrap:wrap"},
        el("button", {class: "l", type: "button", onclick: async () => { if (!confirm("Make a new link? The old one will stop working.")) return; try { await linkApi("POST", {action: "create", hours: link.expires ? Math.max(1, Math.round((link.expires - Date.now()) / 36e5)) : null}); renderSitter(); } catch (e) { err(e.message); } }}, "New link (old one stops)"),
        el("button", {class: "l", type: "button", onclick: async () => { try { await linkApi("POST", {action: "revoke"}); toast("Sitter link turned off"); renderSitter(); } catch (e) { err(e.message); } }}, "Turn off")),
      note);
  } else {
    const dur = el("select", {"aria-label": "How long the link works"}, el("option", {value: ""}, "Until I turn it off"), el("option", {value: "12"}, "12 hours"), el("option", {value: "24"}, "24 hours"), el("option", {value: "72"}, "3 days"), el("option", {value: "168"}, "1 week"));
    dur.value = "24";
    card.append(el("div", {class: "row", style: "margin-top:8px;gap:8px;flex-wrap:wrap"}, dur,
      el("button", {class: "p", type: "button", onclick: async () => { try { await linkApi("POST", {action: "create", hours: dur.value ? Number(dur.value) : null}); renderSitter(); } catch (e) { err(e.message); } }}, "Create sitter link")), note);
  }
  return card;
}

async function renderSitter() {
  const root = $("#t-sitter");
  let s; try { s = (await load("sitter"))[0] || {}; } catch (e) { err(e.message); return; }
  const g = k => s[k] || [];
  const visit = s.visit || {};
  const view = sitterView;
  root.classList.toggle("sitter-view", view);
  const out = [];
  const field = (label, input) => el("label", {class: "sf"}, el("span", {}, label), input);
  const txt = (ph, val, max) => { const i = el("input", {type: "text", placeholder: ph, maxlength: max || 200}); i.value = val || ""; return i; };
  const area = (ph, val) => { const i = el("textarea", {rows: 2, placeholder: ph, maxlength: 600}); i.value = val || ""; return i; };
  const ctl = (...c) => el("span", {class: "row editctl noprint", style: "gap:4px"}, ...c);
  const mvBtns = (key, id) => [el("button", {class: "l", "aria-label": "Move up", onclick: () => sitMove(key, id, -1)}, "↑"), el("button", {class: "l", "aria-label": "Move down", onclick: () => sitMove(key, id, 1)}, "↓")];

  /* ---- top: title, view switch, print ---- */
  const seg = (v, label) => el("button", {type: "button", role: "radio", "aria-checked": String(sitterView === v), class: "segb", onclick: () => { sitterView = v; renderSitter(); }}, label);
  out.push(el("div", {class: "card sit-head noprint"},
    el("div", {class: "row", style: "justify-content:space-between;gap:10px;flex-wrap:wrap"}, el("strong", {style: "font-size:1.6rem"}, "Babysitter"),
      el("div", {class: "seg", role: "radiogroup", "aria-label": "Who is looking"}, seg(false, "Edit"), seg(true, "Sitter view"))),
    el("div", {class: "mute"}, view ? "This is what the sitter sees. Tap a number to call, tick the checklist as you go." : "Fill this in once and keep it up to date. Switch to Sitter view to hand over the phone, print it, or send the sitter link."),
    el("div", {class: "row", style: "margin-top:8px;gap:8px;flex-wrap:wrap"}, el("button", {class: "p", onclick: () => printSitter()}, "🖨️ Print for the sitter"))));

  if (view) { const box = document.createElement("div"); SitterView.render(box, s, {tick: sitTick}); out.push(...box.children); root.replaceChildren(...out); return; }

  /* ---- sitter link ---- */
  let link = null; try { link = await linkApi("GET"); } catch { /* an older server, or no permission: the card explains itself when empty */ }
  if (link !== null) out.push(linkCard(link));

  /* ---- this visit ---- */
  const vKeys = [["when", "When", "Saturday 6 pm to 11 pm"], ["where", "Where we are", "Dinner at Luigi's, 12 Main St"], ["back", "Back by", "About 11"], ["note", "Anything else tonight", "Friend dropping by at 8"]];
  const vf = el("form", {class: "card", onsubmit: e => e.preventDefault()}, el("strong", {}, "This visit"));
  const vgrid = el("div", {class: "sit-grid"});
  vKeys.forEach(([k, l, ph]) => { const i = txt(ph, visit[k]); i.onchange = () => sitSave(x => { x.visit[k] = i.value.trim(); }); vgrid.append(field(l, i)); });
  vf.append(vgrid, el("div", {class: "mute"}, "Saved as you type. Update it each time."));
  out.push(vf);

  /* ---- tonight's checklist (the sitter ticks it) ---- */
  const cl = el("ul", {class: "list sit-checks"});
  g("checks").forEach(c => cl.append(el("li", {class: c.done ? "done" : ""},
    el("label", {class: "sit-tick"}, el("input", {type: "checkbox", ...(c.done ? {checked: ""} : {}), "aria-label": c.text, onchange: e => sitTick(c.id, e.target.checked)}), el("i", {})),
    el("div", {class: "grow"}, c.text, c.done && c.doneAt ? el("span", {class: "mute"}, "  · done " + new Date(c.doneAt).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"})) : ""),
    ctl(...mvBtns("checks", c.id), el("button", {class: "l", onclick: () => sitDelete("checks", c.id, "that item")}, "✕")))));
  if (!g("checks").length) cl.append(el("li", {class: "mute"}, "Things for the sitter to tick off: bath done, medicine given, kids asleep…"));
  const ci = txt("Add an item (Bath done, Medicine given…)", "", 120);
  const cf = el("form", {class: "row editctl noprint", style: "gap:8px;margin-top:10px;flex-wrap:wrap", onsubmit: async e => {
    e.preventDefault(); if (!ci.value.trim()) return;
    const item = {id: uid(), text: ci.value.trim(), done: false, doneAt: null};
    await sitSave(x => { x.checks.push(item); }); renderSitter();
  }}, ci, el("button", {class: "p"}, "Add"));
  const clearBtn = el("button", {class: "l editctl noprint", type: "button", onclick: async () => { await sitSave(x => { x.checks.forEach(c => { c.done = false; c.doneAt = null; }); }); toast("All ticks cleared"); renderSitter(); }}, "Clear all ticks for a new evening");
  const done = g("checks").filter(c => c.done).length;
  out.push(el("div", {class: "card sit-plan"}, el("div", {class: "row", style: "justify-content:space-between"}, el("strong", {}, "Tonight's checklist"), g("checks").length ? el("span", {class: "mute"}, done + " of " + g("checks").length + " done") : ""), cl, cf, g("checks").length ? el("div", {style: "margin-top:6px"}, clearBtn) : ""));

  /* ---- emergency numbers ---- */
  const nums = el("ul", {class: "list sit-nums"});
  g("numbers").forEach(n => nums.append(el("li", {},
    el("div", {class: "grow"}, n.label), el("a", {class: "tel", href: SitterView.telHref(n.number)}, n.number),
    ctl(el("button", {class: "l", onclick: () => sitDelete("numbers", n.id, n.label)}, "✕")))));
  if (!g("numbers").length) nums.append(el("li", {class: "mute"}, "Nothing yet. Add the numbers a sitter would need."));
  const numCard = el("div", {class: "card sit-emerg"}, el("strong", {}, "Emergency and contact numbers"), nums);
  const lab = txt("Who (Mom, Doctor, Poison control…)", "", 60), num = txt("Number", "", 40);
  num.setAttribute("inputmode", "tel");
  const addNum = el("form", {class: "row editctl noprint", style: "gap:8px;margin-top:10px;flex-wrap:wrap", onsubmit: async e => {
    e.preventDefault(); if (!lab.value.trim() || !num.value.trim()) return;
    const item = {id: uid(), label: lab.value.trim(), number: num.value.trim()};
    await sitSave(x => { x.numbers.push(item); }); renderSitter();
  }}, lab, num, el("button", {class: "p"}, "Add"));
  const chips = el("div", {class: "chips editctl noprint", style: "margin-top:8px"}, ...["Mom", "Dad", "Emergency services", "Poison control", "Doctor", "Neighbour"].map(l => el("button", {type: "button", class: "chip", onclick: () => { lab.value = l; num.focus(); }}, l)));
  const imp = el("button", {class: "l editctl noprint", onclick: async () => {
    try {
      const info = (await load("info")).filter(i => !i.type && i.label && i.value);
      let added = 0;
      await sitSave(x => { info.forEach(i => { if (!x.numbers.some(n => n.label === i.label && n.number === i.value)) { x.numbers.push({id: uid(), label: i.label, number: i.value}); added++; } }); });
      toast(added ? "Added " + added + " from the WiFi tab" : "Nothing new on the WiFi tab"); renderSitter();
    } catch { err("Could not read the WiFi tab"); }
  }}, "Copy household info from the WiFi tab");
  numCard.append(addNum, chips, el("div", {style: "margin-top:6px"}, imp));
  out.push(numCard);

  /* ---- the kids ---- */
  const kidForm = k => {
    const f = {name: txt("Name", k && k.name, 60), age: txt("Age", k && k.age, 20), bed: txt("Bedtime, e.g. 8:00 pm", k && k.bedtime, 40), med: area("Allergies and medicine (important)", k && k.medical), nts: area("Likes, fears, routine, comfort items…", k && k.notes)};
    return el("form", {class: "card editctl noprint", onsubmit: async e => {
      e.preventDefault(); if (!f.name.value.trim()) return;
      const item = {id: k ? k.id : uid(), name: f.name.value.trim(), age: f.age.value.trim(), bedtime: f.bed.value.trim(), medical: f.med.value.trim(), notes: f.nts.value.trim()};
      await sitSave(x => { const i = x.kids.findIndex(y => y.id === item.id); i >= 0 ? (x.kids[i] = item) : x.kids.push(item); });
      editingKid = null; renderSitter();
    }}, el("strong", {}, k ? "Edit " + k.name : "Add a child"), el("div", {class: "sit-grid"}, field("Name", f.name), field("Age", f.age), field("Bedtime", f.bed)), field("Allergies and medicine", f.med), field("Notes", f.nts),
      el("div", {class: "row", style: "gap:8px;margin-top:8px"}, el("button", {class: "p"}, k ? "Save" : "Add child"), k ? el("button", {type: "button", class: "l", onclick: () => { editingKid = null; renderSitter(); }}, "Cancel") : ""));
  };
  out.push(el("div", {class: "sit-sec"}, el("h3", {}, "The kids")));
  g("kids").forEach(k => {
    if (editingKid === k.id) return out.push(kidForm(k));
    out.push(el("div", {class: "card kid"},
      el("div", {class: "row", style: "justify-content:space-between;gap:6px"}, el("strong", {style: "font-size:1.5rem"}, k.name + (k.age ? " · " + k.age : "")), ctl(el("button", {class: "l", onclick: () => { editingKid = k.id; renderSitter(); }}, "Edit"), el("button", {class: "l", onclick: () => sitDelete("kids", k.id, k.name)}, "✕"))),
      k.bedtime ? el("div", {class: "sit-line"}, el("b", {}, "Bedtime "), k.bedtime) : "",
      k.medical ? el("div", {class: "sit-line sit-alert"}, el("b", {}, "Allergies / medicine "), k.medical) : "",
      k.notes ? el("div", {class: "sit-line"}, k.notes) : ""));
  });
  out.push(kidForm(null));

  /* ---- generic ordered lists: instructions, schedule, meals, anything else ---- */
  const section = (title, key, hint, rowEl, fields, build, extra) => {
    const items = g(key), card = el("div", {class: "card"}, el("strong", {}, title)), ul = el("ul", {class: "list sit-list"});
    items.forEach((it, i) => ul.append(el("li", {}, rowEl(it, i), ctl(...mvBtns(key, it.id), el("button", {class: "l", onclick: () => sitDelete(key, it.id, "that line")}, "✕")))));
    if (!items.length) ul.append(el("li", {class: "mute"}, hint));
    card.append(ul);
    const inputs = fields.map(([ph, max]) => txt(ph, "", max));
    card.append(el("form", {class: "row editctl noprint", style: "gap:8px;margin-top:10px;flex-wrap:wrap", onsubmit: async e => {
      e.preventDefault();
      const item = build(inputs.map(i => i.value.trim())); if (!item) return; item.id = uid();
      await sitSave(x => { x[key].push(item); }); renderSitter();
    }}, ...inputs, el("button", {class: "p"}, "Add")));
    if (extra) card.append(extra);
    return card;
  };
  out.push(el("div", {class: "sit-sec"}, el("h3", {}, "Instructions")));
  out.push(section("House rules and routine", "rules", "Add the things the sitter needs to know: screens, snacks, who may come to the door…",
    (it, i) => el("div", {class: "grow"}, el("b", {class: "sit-n"}, (i + 1) + ". "), it.text), [["An instruction", 300]], v => v[0] ? {text: v[0]} : null));
  out.push(section("Schedule", "times", "Bath at 7, pyjamas at 7:30, lights out at 8…",
    it => el("div", {class: "grow"}, el("b", {class: "sit-t"}, it.time + "  "), it.what), [["Time (7:30 pm)", 20], ["What happens", 200]], v => v[1] ? {time: v[0], what: v[1]} : null));
  const calBtn = el("button", {class: "l editctl noprint", type: "button", onclick: async () => {
    try {
      const rows = await sitMealsFromCalendar();
      if (!rows.length) return toast("No Meals calendar events for the next three days");
      await sitSave(x => { rows.forEach(([d, w]) => { if (!x.meals.some(m => m.when === d && m.what === w)) x.meals.push({id: uid(), when: d, what: w}); }); });
      toast("Added " + rows.length + " from the Meals calendar"); renderSitter();
    } catch { err("Could not read the calendar"); }
  }}, "Add today's and the next two days' meals from the Meals calendar");
  out.push(section("Meal plan", "meals", "Add what the kids can have: dinner, snacks, drinks…",
    it => el("div", {class: "grow"}, el("b", {class: "sit-t"}, it.when + "  "), it.what), [["Meal (Dinner, Snack…)", 40], ["What", 200]], v => v[1] ? {when: v[0] || "Meal", what: v[1]} : null, el("div", {style: "margin-top:6px"}, calBtn)));
  out.push(section("Anything else", "extras", "Pets, Wi-Fi, where the torch is, the TV rules, a neighbour to ask…",
    it => el("div", {class: "grow"}, el("b", {}, it.title + ": "), it.text), [["Topic (Pets, Wi-Fi…)", 60], ["Details", 300]], v => v[1] ? {title: v[0] || "Note", text: v[1]} : null));

  root.replaceChildren(...out);
}

/* print: switch to the read-only view, print, then go back to what you were doing */
function printSitter() {
  const was = sitterView; sitterView = true;
  renderSitter().then(() => {
    const done = () => { removeEventListener("afterprint", done); sitterView = was; if (curTab === "sitter") renderSitter(); };
    addEventListener("afterprint", done);
    setTimeout(() => print(), 150);
  });
}

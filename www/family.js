"use strict";
/* The Family tab: pair this home with relatives' HomeDrops and send each other messages (docs/FAMILY-CIRCLE-DESIGN.md).
   All text from other homes is shown as text, never as HTML. Uses el/toast/show/askPin/H from app.js. */
const FAM = { s: null, invite: null, joining: false, to: null, pollId: null, reach: {} };

async function famApi(body) {
  const go = (pin) => fetch("api/circle", { method: body ? "POST" : "GET", headers: { ...H, ...(pin ? { "X-Pin": pin } : {}), "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), cache: "no-store" });
  let r = await go();
  if (r.status === 401) { const p = askPin(); if (!p) throw new Error("A PIN is needed for this."); r = await go(p); if (r.status === 401) { delete H["X-Pin"]; try { delete localStorage.pin; } catch { /* ignore */ } throw new Error("That PIN is not right."); } }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "That did not work (" + r.status + ").");
  return j;
}
const famWhen = (t) => { if (!t) return "never"; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : new Date(t).toLocaleDateString(); };
const famSay = (text, bad) => { const m = $("#fam-msg"); if (m) { m.textContent = text; m.className = "msg" + (bad ? " bad" : ""); m.hidden = !text; } };

/* a small badge on the Family tab when there are unread messages */
function famBadge(n) {
  document.querySelectorAll('#tabs button[data-t="family"], #moresheet button[data-t="family"]').forEach((b) => {
    let i = b.querySelector(".badge"); if (!n) { if (i) i.remove(); return; }
    if (!i) { i = el("i", { class: "badge", "aria-label": "unread messages" }); b.append(i); }
    i.textContent = n > 9 ? "9+" : String(n);
  });
}
async function famPoll() { try { const s = await famApi(); famBadge(s.unread); if (curTab === "today" && s.unread !== FAM.lastUnread) { FAM.lastUnread = s.unread; renderToday(); } } catch { /* offline */ } }
setTimeout(famPoll, 1500); setInterval(famPoll, 60000);

async function renderFamily() {
  try { FAM.s = await famApi(); } catch (e) { $("#t-family").replaceChildren(el("div", { class: "card" }, el("strong", {}, "Family"), el("p", { class: "msg bad" }, e.message))); return; }
  drawFamily();
  clearInterval(FAM.pollId); FAM.pollId = setInterval(async () => { if (curTab !== "family") return clearInterval(FAM.pollId); if (document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName)) return; try { FAM.s = await famApi(); drawFamily(); } catch { /* keep what is showing */ } }, 15000);
  famApi({ action: "ping" }).then((s) => { FAM.reach = Object.fromEntries(s.peers.map((p) => [p.id, p.reach])); if (curTab === "family") { FAM.s = s; drawFamily(); } }).catch(() => {});
}

async function famAct(body, ok) {
  try { const r = await famApi(body); if (r.peers) FAM.s = r; else FAM.s = await famApi(); if (ok) toast(ok); drawFamily(); return r; }
  catch (e) { famSay(e.message, true); throw e; }
}

function drawFamily() {
  const s = FAM.s, root = $("#t-family"), kids = [];
  famBadge(s.unread);
  const ready = s.self.name && s.self.url;

  /* 1 this home */
  const nm = el("input", { type: "text", maxlength: "40", value: s.self.name, placeholder: "Name of this home, e.g. Fisher home", "aria-label": "Name of this home" });
  const ad = el("input", { type: "text", value: s.self.url, placeholder: "http://this-computer.your-network.ts.net:8080", "aria-label": "Address other homes use to reach this one", inputmode: "url", autocapitalize: "off" });
  const ts = s.tailscale || {};
  const tsLine = !ts.installed ? "Tailscale is not installed on this computer." : ts.state === "Running" ? "Tailscale is connected" + (ts.dns ? " as " + ts.dns : "") + "." : ts.state === "NeedsLogin" ? "Tailscale needs you to sign in." : "Tailscale is " + (ts.state || "unknown") + ".";
  const need = !ts.installed || ts.state !== "Running";
  kids.push(el("div", { class: "card" }, el("strong", {}, ready ? "This home" : "Set up this home"),
    el("div", { class: "mute" }, "Homes join a private family network (Tailscale). Each home keeps its own photos, calendar and lists; only messages travel between homes."),
    el("form", { class: "fgrid", style: "margin-top:10px", onsubmit: async (e) => { e.preventDefault(); try { await famApi({ action: "setname", name: nm.value }); if (ad.value.trim()) await famApi({ action: "seturl", url: ad.value }); FAM.s = await famApi(); famSay(""); toast("Saved"); drawFamily(); } catch (x) { famSay(x.message, true); } } },
      el("label", {}, el("span", {}, "Home name"), nm), el("label", {}, el("span", {}, "This home's address"), ad),
      el("div", { class: "row", style: "gap:8px" }, el("button", { class: "p" }, "Save"),
        s.suggest && s.suggest !== s.self.url ? el("button", { class: "l", type: "button", onclick: () => { ad.value = s.suggest; } }, "Use " + s.suggest.replace(/^http:\/\//, "")) : "")),
    el("div", { class: "verstate " + (need ? "warn" : "ok"), role: "status" }, tsLine),
    need ? el("div", { class: "mute" }, "Set it up with one command on this computer: ", el("code", {}, "./setup/tailscale-setup.sh")) : "",
    s.self.url && !s.encrypted ? el("div", { class: "warn" }, "This address is not a Tailscale (or https) address, so messages would not be encrypted on the way.") : "",
    el("label", { class: "opt", style: "color:var(--ink)" }, (() => { const c = el("input", { type: "checkbox", ...(s.ownDevices ? { checked: "" } : {}) }); c.onchange = () => famAct({ action: "owndevices", on: c.checked }).catch(() => (c.checked = !c.checked)); return c; })(), "Let my own Tailscale devices open HomeDrop normally"),
    el("div", { class: "mute" }, "Off by default. Other homes on the family network can only send messages, never browse your HomeDrop. Switch this on to open your own HomeDrop from your phone over Tailscale (needs every family computer to join with a tagged key).")));

  /* 2 homes */
  const homes = el("ul", { class: "list famhomes" });
  s.peers.forEach((p) => {
    const r = FAM.reach[p.id];
    homes.append(el("li", {}, el("span", { class: "dot " + (r === "ok" ? "ok" : r ? "bad" : "") }), el("div", { class: "grow" }, p.name, el("span", { class: "mute" }, "  " + (r === "ok" ? "online" : r === "needs re-pairing" ? "needs re-pairing" : r === "unreachable" ? "not reachable now · last seen " + famWhen(p.lastSeen) : "last seen " + famWhen(p.lastSeen)))),
      el("details", { class: "perm" }, el("summary", { class: "l" }, "May send me"), ...[["messages", "Messages"], ["recipes", "Recipes"], ["photos", "Photo galleries"]].map(([k, label]) => el("label", { class: "opt", style: "color:var(--ink)" }, (() => { const c = el("input", { type: "checkbox", ...(p.allow[k] ? { checked: "" } : {}) }); c.onchange = () => famAct({ action: "allow", id: p.id, kind: k, on: c.checked }).catch(() => (c.checked = !c.checked)); return c; })(), label))),
      el("button", { class: "l noprint", "aria-label": "Remove " + p.name, onclick: async () => { if (!confirm(`Remove ${p.name} from your family circle? You can pair again later.`)) return; await famAct({ action: "unpair", id: p.id }, "Removed " + p.name).catch(() => {}); } }, "Remove")));
  });
  if (!s.peers.length) homes.append(el("li", { class: "mute" }, ready ? "No homes yet. Press Invite a home, or paste a code you were sent." : "Name this home and set its address first."));
  const addBox = el("div", { class: "famadd" });
  if (ready) {
    addBox.append(el("div", { class: "row", style: "gap:8px;flex-wrap:wrap;margin-top:12px" },
      el("button", { class: "p", type: "button", onclick: async () => { try { FAM.invite = await famApi({ action: "invite" }); FAM.joining = false; drawFamily(); } catch (e) { famSay(e.message, true); } } }, "Invite a home"),
      el("button", { class: "l", type: "button", onclick: () => { FAM.joining = !FAM.joining; FAM.invite = null; drawFamily(); } }, "I have a code")));
    if (FAM.invite) {
      const left = Math.max(0, Math.round((FAM.invite.expires - Date.now()) / 60000));
      const box = el("div", { class: "famcode" });
      addBox.append(el("div", { class: "upfile" }, el("strong", { style: "font-size:1.15rem" }, "Send this code to the other home"),
        el("div", { class: "mute" }, `Works once, for ${left} more minutes. Send it privately (message, email); anyone holding it can join until it is used.`),
        el("textarea", { readonly: "", rows: "3", "aria-label": "Invite code", onfocus: (e) => e.target.select() }, FAM.invite.code),
        el("div", { class: "row", style: "gap:8px;margin-top:8px" }, el("button", { class: "p", type: "button", onclick: async () => { try { await navigator.clipboard.writeText(FAM.invite.code); toast("Copied"); } catch { toast("Select the code and copy it"); } } }, "Copy"),
          el("button", { class: "l", type: "button", onclick: () => { FAM.invite = null; drawFamily(); } }, "Done")), box));
      try { const qr = qrcode(0, "L"); qr.addData(FAM.invite.code); qr.make(); box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true }); box.classList.add("qr"); } catch { /* code too long for a QR: the text still works */ }
    }
    if (FAM.joining) {
      const ta = el("textarea", { rows: "3", placeholder: "Paste the invite code here (starts with HD1.)", "aria-label": "Invite code" });
      addBox.append(el("form", { class: "upfile", onsubmit: async (e) => { e.preventDefault(); const b = e.target.querySelector("button.p"); b.disabled = true; b.textContent = "Connecting…"; try { const r = await famApi({ action: "join", code: ta.value.trim() }); FAM.joining = false; famSay(""); FAM.s = await famApi(); toast("Joined " + r.joined); renderFamily(); } catch (x) { b.disabled = false; b.textContent = "Join"; famSay(x.message, true); } } },
        ta, el("div", { class: "row", style: "gap:8px;margin-top:8px" }, el("button", { class: "p" }, "Join"), el("button", { class: "l", type: "button", onclick: () => { FAM.joining = false; drawFamily(); } }, "Cancel"))));
    }
  }
  kids.push(el("div", { class: "card" }, el("div", { class: "row", style: "justify-content:space-between" }, el("strong", {}, "Homes"), s.peers.length ? el("button", { class: "l", onclick: () => renderFamily() }, "Check now") : ""), homes, addBox,
    el("p", { id: "fam-msg", class: "msg", role: "status", hidden: "" })));

  /* 2b photo galleries from and to other homes */
  const MB = (n) => n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : Math.max(1, Math.round(n / 1e6)) + " MB";
  if (s.offers_in.length) kids.push(el("div", { class: "card" }, el("strong", {}, "Photos from the family"),
    el("ul", { class: "list" }, ...s.offers_in.map((o) => el("li", { style: "align-items:flex-start" }, el("div", { class: "grow" }, el("b", {}, o.name), el("span", { class: "mute" }, `  from ${o.from_name} · ${o.count} files · ${MB(o.size)}`),
      o.state === "fetching" ? el("div", { class: "mute" }, `Copying… ${o.got} of ${o.count}`) : "",
      o.state === "done" ? el("div", { class: "mute" }, "Copied. It is now a gallery in your Gallery tab.") : "",
      o.state === "failed" ? el("div", { class: "warn" }, o.error || "Something went wrong.") : "",
      o.state === "offered" ? el("div", { class: "mute" }, "Nothing is copied until you say yes.") : ""),
      o.state === "offered" || o.state === "failed" ? el("button", { class: "p", type: "button", onclick: () => famAct({ action: "offer_get", id: o.id }) }, o.state === "failed" ? "Try again" : "Copy to my HomeDrop") : "",
      o.state === "done" ? el("button", { class: "p", type: "button", onclick: () => { mediaFilter = "album:f" + o.id; show("gallery"); } }, "Open") : "",
      o.state !== "fetching" ? el("button", { class: "l", type: "button", onclick: () => famAct({ action: "offer_dismiss", id: o.id }) }, o.state === "done" ? "Clear" : "Not now") : "")))));
  if (s.offers_in.some((o) => o.state === "fetching")) { clearTimeout(FAM.fetchT); FAM.fetchT = setTimeout(async () => { if (curTab !== "family") return; try { FAM.s = await famApi(); drawFamily(); } catch { /* retry on next tick */ } }, 2500); }
  if (s.offers_out.length) kids.push(el("div", { class: "card" }, el("strong", {}, "Galleries you are sharing"),
    el("div", { class: "mute" }, "Homes you shared with can copy these until you stop sharing (or for 30 days)."),
    el("ul", { class: "list" }, ...s.offers_out.map((o) => el("li", {}, el("div", { class: "grow" }, el("b", {}, o.name), el("span", { class: "mute" }, `  ${o.count} files · ${MB(o.size)} · with ${o.to.join(", ")}`)),
      el("button", { class: "l", type: "button", onclick: () => famAct({ action: "offer_stop", id: o.id }, "Stopped sharing") }, "Stop sharing"))))));

  /* 3 messages */
  if (s.peers.length) {
    const ta = el("textarea", { rows: "2", maxlength: "2000", placeholder: "Write a message to your family…", "aria-label": "Message" });
    const sel = FAM.to || new Set(s.peers.map((p) => p.id));
    const chips = el("div", { class: "chips", style: "margin-top:8px" });
    if (s.peers.length > 1) s.peers.forEach((p) => chips.append(el("button", { type: "button", class: "chip" + (sel.has(p.id) ? " sel" : ""), "aria-pressed": String(sel.has(p.id)), onclick: () => { sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id); FAM.to = sel; drawFamily(); } }, p.name)));
    kids.push(el("div", { class: "card" }, el("div", { class: "row", style: "justify-content:space-between" }, el("strong", {}, "Messages"), s.unread ? el("button", { class: "l", onclick: () => famAct({ action: "read", id: "all" }) }, "Mark all read") : ""),
      el("form", { style: "margin-top:8px", onsubmit: async (e) => { e.preventDefault(); const t = ta.value.trim(); if (!t || !sel.size) return; try { await famAct({ action: "send", text: t, to: [...sel] }, "Sent"); } catch { /* shown */ } } },
        ta, chips, el("div", { class: "row", style: "margin-top:8px" }, el("button", { class: "p", disabled: sel.size ? undefined : "" }, "Send"), el("span", { class: "mute" }, "Homes that are switched off get it when they are back."))),
      feed(s)));
  }
  root.replaceChildren(...kids);
}

function feed(s) {
  const items = [...s.inbox.map((m) => ({ t: m.ts, kind: "in", m })), ...s.sent.map((m) => ({ t: m.ts, kind: "out", m }))].sort((a, b) => b.t - a.t).slice(0, 60);
  const ul = el("ul", { class: "list famfeed" });
  items.forEach(({ kind, m }) => {
    if (kind === "in") ul.append(el("li", { class: "in" + (m.read ? "" : " unread") }, el("div", { class: "grow" }, el("div", { class: "mute" }, "From " + m.from_name + " · " + famWhen(m.ts)), el("div", { class: "mt" }, m.text)),
      !m.read ? el("button", { class: "l", onclick: () => famAct({ action: "read", id: m.id }) }, "Read") : "", el("button", { class: "l", "aria-label": "Delete message", onclick: () => famAct({ action: "delete", id: m.id }) }, "✕")));
    else {
      const failed = m.to.some((t) => t.state === "failed");
      ul.append(el("li", { class: "out" }, el("div", { class: "grow" }, el("div", { class: "mute" }, "You · " + famWhen(m.ts) + " · " + m.to.map((t) => t.name + (t.state === "delivered" ? " ✓ delivered" : t.state === "failed" ? " ✕ could not deliver" : " … waiting")).join(", ")), el("div", { class: "mt" }, m.text)),
        failed ? el("button", { class: "l", onclick: () => famAct({ action: "resend", id: m.id }, "Trying again") }, "Resend") : "", el("button", { class: "l", "aria-label": "Remove from this list", onclick: () => famAct({ action: "clearsent", id: m.id }) }, "✕")));
    }
  });
  if (!items.length) ul.append(el("li", { class: "mute" }, "No messages yet."));
  return ul;
}

/* ---------- recipes: send one to a home, and the box of recipes homes sent you ---------- */
async function famSendRecipe(r, card) {
  card.querySelector(".famsend")?.remove();
  let s; try { s = await famApi(); } catch (e) { return err(e.message); }
  if (!s.peers.length) return toast("Add a home in the Family tab first");
  const sel = new Set(s.peers.map((p) => p.id)), chips = el("div", { class: "chips", style: "margin-top:8px" });
  const draw = () => { chips.replaceChildren(...s.peers.map((p) => el("button", { type: "button", class: "chip" + (sel.has(p.id) ? " sel" : ""), "aria-pressed": String(sel.has(p.id)), onclick: () => { sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id); draw(); } }, p.name))); };
  draw();
  const panel = el("div", { class: "upfile famsend" }, el("strong", { style: "font-size:1.15rem" }, `Send "${r.title}" to…`),
    el("div", { class: "mute" }, "They get a copy to keep or ignore. Your recipe is not changed. A photo is included if it is under 500 KB."), chips,
    el("div", { class: "row", style: "gap:8px;margin-top:8px" }, el("button", { class: "p", type: "button", onclick: async (e) => { if (!sel.size) return; e.target.disabled = true; try { await famApi({ action: "sendrecipe", id: r.id, to: [...sel] }); toast("Sent. Homes that are off get it when they are back."); panel.remove(); } catch (x) { e.target.disabled = false; err(x.message); } } }, "Send"),
      el("button", { class: "l", type: "button", onclick: () => panel.remove() }, "Cancel")));
  card.append(panel);
}

async function famRecipeInbox() {
  let s; try { s = await famApi(); } catch { return null; }
  if (!s.recipes || !s.recipes.length) return null;
  const card = el("div", { class: "card famcard" }, el("strong", {}, "Recipes from the family (" + s.recipes.length + ")"));
  s.recipes.forEach((x) => {
    const rc = x.recipe, url = safeUrl(rc.url || "");
    card.append(el("details", { class: "mgr", style: "margin-top:10px" }, el("summary", {}, el("b", {}, rc.title), el("span", { class: "mute" }, "  from " + x.from_name)),
      rc.photo ? el("img", { class: "rhero", src: "photos/" + encodeURIComponent(rc.photo), alt: rc.title }) : "",
      url ? el("p", { class: "mute" }, "Link: " + url) : "",
      rc.ingredients ? el("div", {}, el("strong", {}, "Ingredients"), el("div", { class: "note" }, rc.ingredients)) : "",
      rc.steps ? el("div", { style: "margin-top:8px" }, el("strong", {}, "Steps"), el("div", { class: "note" }, rc.steps)) : "",
      el("div", { class: "row", style: "margin-top:10px;gap:8px" },
        el("button", { class: "p", type: "button", onclick: async (e) => {
          e.target.disabled = true;
          try { await mutate("recipes", (a) => { a.push({ id: uid(), ts: Date.now(), title: rc.title, url: rc.url || "", photo: rc.photo || undefined, ingredients: rc.ingredients || "", steps: rc.steps || "" }); }); await famApi({ action: "recipe_keep", id: x.id }); famBadge((await famApi()).unread); toast("Saved to your recipes"); renderRecipes(); }
          catch (er) { e.target.disabled = false; err(er.message); }
        } }, "Save to my recipes"),
        el("button", { class: "l", type: "button", onclick: async () => { if (!confirm(`Dismiss "${rc.title}"? It is deleted from this list.`)) return; try { await famApi({ action: "recipe_dismiss", id: x.id }); famBadge((await famApi()).unread); renderRecipes(); } catch (er) { err(er.message); } } }, "Not now"))));
  });
  return card;
}

/* ---------- share one of your galleries with a home ---------- */
async function famShareAlbum(alb, card) {
  card.querySelector(".famsend")?.remove();
  let s; try { s = await famApi(); } catch (e) { return err(e.message); }
  if (!s.peers.length) return toast("Add a home in the Family tab first");
  const sel = new Set(s.peers.map((p) => p.id)), chips = el("div", { class: "chips", style: "margin-top:8px" });
  const draw = () => { chips.replaceChildren(...s.peers.map((p) => el("button", { type: "button", class: "chip" + (sel.has(p.id) ? " sel" : ""), "aria-pressed": String(sel.has(p.id)), onclick: () => { sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id); draw(); } }, p.name))); };
  draw();
  const panel = el("div", { class: "upfile famsend" }, el("strong", { style: "font-size:1.15rem" }, `Share "${alb.name}" with…`),
    el("div", { class: "mute" }, "They are told it is available and choose whether to copy it. Their copy is a new gallery; yours is not changed. Up to 200 files or 1 GB. Stop sharing any time from the Family tab."), chips,
    el("div", { class: "row", style: "gap:8px;margin-top:8px" }, el("button", { class: "p", type: "button", onclick: async (e) => { if (!sel.size) return; e.target.disabled = true; try { await famApi({ action: "shareoffer", album: alb.id, to: [...sel] }); toast("Shared. They will see it in their Family tab."); panel.remove(); } catch (x) { e.target.disabled = false; err(x.message); } } }, "Share"),
      el("button", { class: "l", type: "button", onclick: () => panel.remove() }, "Cancel")));
  card.append(panel);
}

"use strict";
/* The separate sitter link: /s/<secret>/ . It can only show the Babysitter page and tick the checklist. */
(function () {
  const base = location.pathname.replace(/[^/]*$/, "");   // "/s/<secret>/"
  const root = document.getElementById("sp"), stamp = document.getElementById("stamp"), err = document.getElementById("err");
  let data = null, busy = false;

  async function api(path, opts) {
    const r = await fetch(base + path, Object.assign({ cache: "no-store", headers: { "X-Requested-With": "sitter" } }, opts));
    if (!r.ok) { const e = new Error(r.status === 404 ? "gone" : "failed"); e.status = r.status; throw e; }
    return r.json();
  }
  function gone() {
    root.replaceChildren();
    const d = document.createElement("div"); d.className = "card gone";
    d.innerHTML = "<strong>This link is no longer valid.</strong><p class='mute'>Ask the family for a new one.</p>";
    root.append(d); stamp.textContent = "";
  }
  function paint() {
    if (data.theme && window.HDTheme) { const t = HDTheme.clean(data.theme); t.bg = HDTheme.cleanBg(null); HDTheme.apply(t); }
    SitterView.render(root, data.sitter || {}, { tick });
    stamp.textContent = "Updated " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  async function tick(id, done) {
    const c = ((data.sitter || {}).checks || []).find((x) => x.id === id);
    if (c) { c.done = done; c.doneAt = done ? Date.now() : null; paint(); }       // show it at once, then confirm with the server
    try { await api("api?a=tick", { method: "POST", headers: { "X-Requested-With": "sitter", "Content-Type": "application/json" }, body: JSON.stringify({ id, done }) }); err.textContent = ""; }
    catch (e) { if (e.status === 404) return gone(); err.textContent = "Could not save that tick. Check the connection."; refresh(); }
  }
  async function refresh() {
    if (busy) return; busy = true;
    try { data = await api("api?a=sitter"); err.textContent = ""; paint(); }
    catch (e) { if (e.status === 404) gone(); else err.textContent = "Could not reach HomeDrop. Showing the last version."; }
    busy = false;
  }
  document.getElementById("print").onclick = () => print();
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
})();

/* Your edits: checklist ticks, edited/added list items, notes, session log.
   Saved to notes.json through serve.py when it is running; otherwise kept in this browser only.
   Shape: { v:1, chk:{needId:true}, tasks:{ taskId:{ txt:{needId:"edited text"}, hide:[needId], note:"summary override",
            add:{next:[{id,text,who,done}], wait:[..], proof:[..]}, notes:[{id,ts,text}], log:[{id,ts,kind,text}] } } } */
(function () {
  "use strict";
  const LS = "pm.state.v1", API = "api/state";
  let state = { v: 1, chk: {}, tasks: {} }, rev = null, server = false, pending = [], inflight = false, timer = null, mode = "browser";
  const pinHeaders = (h) => { try { if (localStorage.pin) h["X-Pin"] = localStorage.pin; } catch (e) { /* ignore */ } return h; };
  const subs = { status: [], external: [] };
  const emit = (k, v) => subs[k].forEach((f) => { try { f(v); } catch (e) { /* ignore */ } });
  const norm = (s) => { s = s && typeof s === "object" ? s : {}; s.v = 1; s.chk = s.chk || {}; s.tasks = s.tasks || {}; return s; };
  const lsGet = () => { try { const v = localStorage.getItem(LS); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  const lsSet = () => { try { localStorage.setItem(LS, JSON.stringify(state)); } catch (e) { /* private mode */ } };
  const setMode = (m) => { mode = m; emit("status", m); };
  const empty = (s) => !Object.keys(s.tasks).length && !Object.keys(s.chk).length;

  async function init() {
    const local = lsGet();
    try {
      const r = await fetch(API, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      state = norm(j.state); rev = j.rev; server = true;
      if (local && empty(state) && !empty(norm(local))) { state = norm(local); flushSoon(0); }
      setMode("file");
    } catch (e) {
      server = false; state = norm(local); setMode("browser");
    }
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refetch(); });
    addEventListener("focus", refetch);
  }

  async function refetch() {
    if (!server || inflight || pending.length) return;
    try {
      const r = await fetch(API, { cache: "no-store" }); if (!r.ok) return;
      const j = await r.json();
      if (j.rev !== rev && !pending.length) { state = norm(j.state); rev = j.rev; lsSet(); emit("external"); }
    } catch (e) { /* server stopped */ }
  }

  function flushSoon(ms) { clearTimeout(timer); timer = setTimeout(flush, ms == null ? 350 : ms); }
  async function flush() {
    if (!server) return;
    if (inflight) return flushSoon(200);
    const n = pending.length;
    inflight = true; setMode("saving");
    try {
      for (let tries = 0; tries < 4; tries++) {
        const r = await fetch(API, { method: "PUT", headers: pinHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ rev, state }) });
        if (r.status === 409) { // the file changed on disk: take theirs, replay our unsaved changes on top
          const j = await r.json(); state = norm(j.state); rev = j.rev; pending.forEach((f) => f(state)); continue;
        }
        if (!r.ok) throw new Error(r.status);
        rev = (await r.json()).rev; pending.splice(0, n); lsSet(); setMode("file"); inflight = false;
        if (pending.length) flushSoon(); else emit("external", "saved");
        return;
      }
      throw new Error("conflict");
    } catch (e) { setMode("error"); }
    inflight = false;
  }

  /* All changes go through mutate(fn). fn must be safe to run again on a fresh copy of the state. */
  function mutate(fn) { fn(state); pending.push(fn); lsSet(); if (server) flushSoon(); }
  const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);

  window.PMState = {
    init, mutate, uid,
    on: (k, f) => subs[k].push(f),
    get mode() { return mode; },
    get: (id) => state.tasks[id] || {},
    isChk: (id) => state.chk[id] === true || (state.chk[id] === undefined && (() => { try { return JSON.parse(localStorage.getItem("pm.chk." + id)) === true; } catch (e) { return false; } })()),
    setChk: (id, v) => mutate((s) => { s.chk[id] = !!v; }),
    T: (s, id) => (s.tasks[id] = s.tasks[id] || {}),
    /* your changes to the map itself: items you added, moved, edited or removed */
    P: (s) => { const p = (s.plan = s.plan || {}); p.added = p.added || []; p.moved = p.moved || []; p.edits = p.edits || {}; p.removed = p.removed || []; return p; },
    all: () => state,
  };
})();

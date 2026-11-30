/* Project Map: dependency-free, works from file:// or any static server (HomeDrop included). */
(function () {
  "use strict";
  const DATA = window.PROJECT_DATA;
  const { projects: PROJECTS, blockers: BLOCKERS } = DATA;
  const BASE = DATA.tasks;               // from data.js
  let TASKS = BASE;                      // data.js plus the changes you made on the page (see buildTasks)
  const DAY = 864e5;
  const toMs = (d) => Date.parse(d + "T00:00:00Z");
  const days = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);
  const ASOF = DATA.asOf;
  const AX0 = DATA.axis.start;
  const AXDAYS = days(AX0, DATA.axis.end);
  const $ = (s, r = document) => r.querySelector(s);
  const sq = (st) => `<i class="sq s-${st}"></i>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmt = (d) => { const x = new Date(toMs(d)); return MON[x.getUTCMonth()] + " " + x.getUTCDate(); };
  const addDays = (d, n) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10);

  const STATUS = {
    done: { label: "Done", desc: "Finished and proven" },
    built: { label: "Built, unproven", desc: "Built and released, not yet proven on the real machine" },
    active: { label: "Active", desc: "Being worked on now" },
    blocked: { label: "Blocked", desc: "Waiting on something outside the code" },
    planned: { label: "Planned", desc: "Not started; position shows sequence, not a commitment" },
    parked: { label: "Parked", desc: "Set aside on purpose" },
    idea: { label: "Idea", desc: "Raised once, never taken further" },
  };

  /* ---------- state ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem("pm." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("pm." + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const ZSTEPS = [3, 5, 8, 12, 17, 24, 34];
  const S = {
    pxd: store.get("pxd", 9),
    quiet: store.get("quiet", 10),
    status: null,
    projects: new Set(PROJECTS.map((p) => p.id)),
    q: "",
    collapsed: new Set(store.get("collapsed", [])),
    sel: null,
    deps: store.get("deps", false),
    view: "time",
    who: "all",
  };

  /* ---------- derived ---------- */
  const byId = {}, dependents = {}, NUM = {};
  const STATUS_KEYS = Object.keys(STATUS);
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  /* The map = data.js tasks + what you did on this page (notes.json "plan"): edits, removals, added items, moves.
     Order in the array is the order on screen inside each project, and every row gets a number (NUM) so you can say "put it at 12". */
  function buildTasks() {
    const plan = PMState.P(PMState.all()), edits = plan.edits, gone = new Set(plan.removed);
    let list = BASE.filter((t) => !gone.has(t.id)).map((t) => (edits[t.id] ? Object.assign({}, t, edits[t.id]) : t));
    const put = (t, before) => {
      let at = before ? list.findIndex((x) => x.id === before) : -1;
      if (at < 0) { for (let i = list.length - 1; i >= 0; i--) if (list[i].proj === t.proj && list[i].grp === t.grp) { at = i + 1; break; } }
      if (at < 0) { for (let i = list.length - 1; i >= 0; i--) if (list[i].proj === t.proj) { at = i + 1; break; } }
      list.splice(at < 0 ? list.length : at, 0, t);
    };
    plan.added.forEach((t) => { if (!gone.has(t.id)) put(Object.assign({ user: true }, t, edits[t.id] || {}), t.before); });
    plan.moved.forEach((m) => {
      const i = list.findIndex((x) => x.id === m.id); if (i < 0) return;
      const t = Object.assign({}, list.splice(i, 1)[0], m.proj ? { proj: m.proj, grp: m.grp } : {});
      put(t, m.before);
    });
    return list;
  }
  function rebuild() {
    TASKS = buildTasks();
    Object.keys(byId).forEach((k) => delete byId[k]); Object.keys(dependents).forEach((k) => delete dependents[k]); Object.keys(NUM).forEach((k) => delete NUM[k]);
    TASKS.forEach((t) => (byId[t.id] = t));
    TASKS.forEach((t) => (t.after || []).forEach((a) => byId[a] && (dependents[a] = dependents[a] || []).push(t.id)));
    let n = 0; PROJECTS.forEach((p) => TASKS.filter((t) => t.proj === p.id).forEach((t) => (NUM[t.id] = ++n)));
  }
  const inOrder = () => PROJECTS.flatMap((p) => TASKS.filter((t) => t.proj === p.id));
  rebuild();

  const lastOf = (t) => t.last || t.end;
  const idleOf = (t) => Math.max(0, days(lastOf(t), ASOF));
  const futureStart = (t) => days(ASOF, t.start) > 0;
  const isOpen = (t) => t.status !== "done";
  function isQuiet(t) {
    if (t.status === "done" || t.status === "parked") return false;
    if (t.status === "planned" && futureStart(t)) return false;
    if (t.status === "idea" && futureStart(t)) return false;
    return idleOf(t) >= S.quiet;
  }
  const needsOf = (t) => (t.need || []).map((n, i) => {
    if (typeof n === "string") { const b = BLOCKERS[n]; return { id: "k:" + n, key: n, who: b.who, title: b.title, detail: b.detail }; }
    return { id: "t:" + t.id + ":" + i, who: n.who, title: n.t };
  });
  const checked = (id) => PMState.isChk(id);

  function matches(t) {
    if (!S.projects.has(t.proj)) return false;
    if (S.q) {
      const hay = [t.name, t.id, t.grp, t.note || "", (t.src || []).join(" "), needsOf(t).map((n) => n.title).join(" ")].join(" ").toLowerCase();
      if (!S.q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  }
  function matchStatus(t) {
    const f = S.status;
    if (!f) return true;
    if (f === "quiet") return isQuiet(t);
    if (f === "shelf") return t.status === "parked" || t.status === "idea";
    return t.status === f;
  }

  /* ---------- header tiles + legend ---------- */
  function renderStats() {
    const base = TASKS.filter(matches);
    const n = (f) => base.filter(f).length;
    const tiles = [
      ["", "All", base.length, "var(--paper)"],
      ["done", "Done", n((t) => t.status === "done"), "var(--sage)"],
      ["built", "Built, unproven", n((t) => t.status === "built"), "var(--teal)"],
      ["active", "Active", n((t) => t.status === "active"), "var(--acc)"],
      ["blocked", "Blocked", n((t) => t.status === "blocked"), "var(--mustard)"],
      ["quiet", "Gone quiet", n(isQuiet), "var(--bad)"],
      ["planned", "Planned", n((t) => t.status === "planned"), "transparent"],
      ["shelf", "Parked / ideas", n((t) => t.status === "parked" || t.status === "idea"), "var(--stone)"],
    ];
    $("#stats").innerHTML = tiles.map(([k, l, c, col]) =>
      `<button class="stat" data-f="${k}" aria-pressed="${(S.status || "") === k}"><b>${c}</b><span><i style="background:${col}"></i>${l}</span></button>`).join("");
  }
  function renderLegend() {
    $("#legend").innerHTML = [
      `<span><i class="sw s-done"></i>Done</span>`,
      `<span><i class="sw s-built"></i>Built, not proven on the machine</span>`,
      `<span><i class="sw s-active"></i>Active</span>`,
      `<span><i class="sw s-blocked"></i>Blocked</span>`,
      `<span><i class="sw s-planned"></i>Planned (sequence only)</span>`,
      `<span><i class="sw s-parked"></i>Parked</span>`,
      `<span><i class="sw s-idea"></i>Idea</span>`,
      `<span><i class="sw" style="border-style:dotted;border-color:var(--bad);height:0;border-width:0 0 3px"></i>Gone quiet since last activity</span>`,
      `<span><i class="sw" style="border-style:dotted;border-color:var(--teal);height:0;border-width:0 0 3px"></i>Built, waiting for proof</span>`,
      `<span>★ release / event</span>`,
      `<span>Striped part = not yet proven on real hardware (solid share = proven)</span>`,
    ].join("");
  }

  /* ---------- chart ---------- */
  const PH = 44, GH = 28, RH = 34, AXH = 52;
  let geom = {};

  function renderChart() {
    const chart = $("#chart");
    const keepL = chart.scrollLeft, keepT = chart.scrollTop;
    const px = S.pxd;
    const LW = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--lw"), 10) || 260;
    const W = Math.round((AXDAYS + 1) * px);
    const X = (d) => days(AX0, d) * px;
    geom = {};
    let y = AXH, rows = "", ptabs = "";
    let any = false;

    for (const p of PROJECTS) {
      const all = TASKS.filter((t) => t.proj === p.id && matches(t));
      const list = all.filter(matchStatus);
      if (!list.length) continue;
      any = true;
      const pc = S.collapsed.has("p:" + p.id), py0 = y;
      const done = all.filter((t) => t.status === "done").length;
      const built = all.filter((t) => t.status === "built").length;
      const first = list.reduce((m, t) => (t.start < m ? t.start : m), "9999");
      const rx = Math.max(0, X(first)), rw = Math.max(40, X(ASOF) + px - rx);
      const rollup = `<div class="rollup" style="left:${rx}px;width:${rw}px" title="${done} done, ${built} built but unproven, ${all.length} total"><b style="width:${(done / all.length) * 100}%"></b><u style="left:${(done / all.length) * 100}%;width:${(built / all.length) * 100}%"></u></div>
        <span class="rolltxt" style="left:${rx + rw + 8}px">${done}/${all.length} proven · ${built} built, unproven · ${all.length - done - built} open</span>`;
      rows += `<div class="row proj ${pc ? "collapsed" : ""}" data-toggle="p:${p.id}"><button class="lab" aria-expanded="${!pc}"><span class="caret">▾</span><span class="nm">${esc(p.name)}<small>${esc(p.sub)}</small></span></button><div class="track" style="width:${W}px">${rollup}</div></div>`;
      y += PH;
      if (pc) { ptabs += ptab(p, py0, y); continue; }
      const groups = [];
      list.forEach((t) => { let g = groups.find((x) => x.n === t.grp); if (!g) groups.push((g = { n: t.grp, items: [] })); g.items.push(t); });
      for (const g of groups) {
        const gk = "g:" + p.id + ":" + g.n, gc = S.collapsed.has(gk);
        rows += `<div class="row grp ${gc ? "collapsed" : ""}" data-toggle="${esc(gk)}"><button class="lab" aria-expanded="${!gc}"><span class="caret">▾</span><span class="nm">${esc(g.n)} (${g.items.length})</span></button><div class="track" style="width:${W}px"></div></div>`;
        y += GH;
        if (gc) continue;
        for (const t of g.items) { rows += taskRow(t, X, W, y); y += RH; }
      }
      ptabs += ptab(p, py0, y);
    }
    if (!any) rows = `<div class="empty">Nothing matches. Clear the search or the status tile.</div>`;

    /* axis + grid */
    let axis = "", grid = "";
    let d = AX0;
    for (let i = 0; i <= AXDAYS; i++, d = addDays(d, 1)) {
      const dt = new Date(toMs(d)), dom = dt.getUTCDate(), dow = dt.getUTCDay();
      const x = i * px;
      if (dom === 1) {
        const nxt = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1));
        const len = Math.min(AXDAYS + 1 - i, Math.round((nxt - dt) / DAY));
        axis += `<div class="mo" style="left:${x}px;width:${len * px}px">${MON[dt.getUTCMonth()]} ${dt.getUTCFullYear()}</div>`;
        grid += `<i class="m" style="left:${x}px"></i>`;
      } else if (i === 0) {
        const len = Math.round((Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) - dt) / DAY);
        axis += `<div class="mo" style="left:0;width:${len * px}px">${MON[dt.getUTCMonth()]} ${dt.getUTCFullYear()}</div>`;
      }
      if (px >= 22) { axis += `<div class="dy" style="left:${x}px;width:${px}px">${dom}</div>`; if (dow === 1) grid += `<i style="left:${x}px"></i>`; }
      else if (dow === 1) { axis += `<div class="dy" style="left:${x}px;width:${px * 7}px">${px >= 8 ? dom : ""}</div>`; grid += `<i style="left:${x}px"></i>`; }
    }
    const tx = X(ASOF) + px / 2;
    axis += `<div class="todayhead" style="left:${tx}px">Today</div>`;

    chart.innerHTML = `<div class="inner" style="width:${LW + W}px">
      <div class="axis"><div class="corner">Task</div><div class="scale" style="width:${W}px">${axis}</div></div>
      <div class="grid" style="width:${W}px">${grid}</div>
      <div class="ptabs">${ptabs}</div>
      ${rows}
      <div class="today" style="left:${LW + tx}px"></div>
      <svg class="deps" id="depsvg" width="${W}" height="${Math.max(0, y - AXH)}"></svg></div>`;
    chart.scrollLeft = keepL; chart.scrollTop = keepT;
    drawDeps();
    renderStats();
  }

  function ptab(p, y0, y1) {
    const h = y1 - y0;
    return `<div class="ptab pc-${p.id}" style="top:${y0 - AXH}px;height:${h}px"><span>${h > 90 ? esc(p.name) : ""}</span></div>`;
  }

  function taskRow(t, X, W, y) {
    const px = S.pxd, st = t.status, last = lastOf(t), idle = idleOf(t), quiet = isQuiet(t);
    let h = "";
    const sel = S.sel === t.id;
    const x0 = X(t.start);
    let right = x0, solidRight;
    const pct = t.pct != null ? t.pct : null;
    const txt = (w, a, b) => (w >= 96 ? a : w >= 40 ? b : "");
    const bar = (l, w, cls, label) => {
      let bg = "";
      if (cls !== "done" && cls !== "planned" && cls !== "idea" && cls !== "parked" && t.proven != null) {
        const c = `var(--c-${cls})`;
        bg = `;background:linear-gradient(to right,${c} ${t.proven}%,transparent ${t.proven}%),repeating-linear-gradient(135deg,${c} 0 4px,color-mix(in srgb,${c} 45%,var(--paper)) 4px 8px)`;
      }
      return `<div class="bar s-${cls}" data-id="${t.id}" style="left:${l}px;width:${Math.max(w, 8)}px${bg}">${bg ? "" : (label || "")}</div>`;
    };
    const tail = (from, to, cls, label) => {
      if (to - from < 4) return "";
      return `<div class="gap ${cls}" data-id="${t.id}" style="left:${from}px;width:${to - from}px"></div>` +
        (to - from > 70 ? `<span class="gaptxt ${cls}" style="left:${from + 6}px">${label}</span>` : "");
    };
    if (st === "done" || st === "built") {
      const w = X(t.end) + px - x0;
      h += bar(x0, w, st, st === "done" ? (w >= 22 ? "✓" : "") : txt(w, `${t.proven || 0}% proven`, `${t.proven || 0}%`));
      right = solidRight = x0 + Math.max(w, 8);
      if (st === "built" && idle > 0) h += tail(x0 + w, X(ASOF) + px, "wait", `${idle}d waiting for proof`);
      if (st === "built") right = Math.max(right, X(ASOF) + px);
    } else if (st === "active" || st === "blocked") {
      const endD = quiet ? last : ASOF;
      const w = Math.max(X(endD) + px - x0, 10);
      h += bar(x0, w, st, txt(w, pct ? `${pct}% built` : "", pct ? `${pct}%` : ""));
      solidRight = x0 + w;
      right = solidRight;
      if (quiet) {
        h += tail(solidRight, X(ASOF) + px, "", `${idle}d quiet`);
        h += `<span class="cross" style="left:${X(ASOF) + px - 8}px">✕</span>`;
        right = X(ASOF) + px;
      }
    } else if (futureStart(t)) {
      const w = X(t.end) + px - x0;
      h += bar(x0, w, st, st === "idea" ? "idea" : "");
      solidRight = right = x0 + Math.max(w, 8);
    } else {
      /* planned / idea / parked that was raised in the past: a pin, then the silence since */
      h += `<div class="pin s-${st}" data-id="${t.id}" style="left:${x0 + px / 2 - 4}px"></div>`;
      solidRight = right = x0 + px / 2 + 8;
      const cls = st === "parked" ? "quiet-par" : "";
      const endx = X(ASOF) + px;
      h += tail(x0 + px / 2 + 8, endx, cls, st === "parked" ? `parked ${days(t.start, ASOF)}d` : `${idle}d since last touched`);
      if (st !== "parked" && quiet) h += `<span class="cross" style="left:${endx - 8}px">✕</span>`;
      right = endx;
    }
    (t.ms || []).forEach(([d, l]) => { h += `<div class="ms" title="${esc(l)}" style="left:${X(d) + px / 2 - 4}px"></div>`; });
    if (px >= 17) (t.ms || []).forEach(([d, l]) => { h += `<span class="gaptxt" style="left:${X(d) + px / 2 + 8}px;top:-1px;color:var(--mute);font-weight:400">${esc(l)}</span>`; });

    geom[t.id] = { y: y + RH / 2, x0, x1: solidRight || right, xr: right };
    const meta = (st === "planned" && futureStart(t)) ? "" : (quiet ? `<span class="idle">${idle}d</span>` : "");
    return `<div class="row task ${sel ? "sel" : ""}" data-id="${t.id}"><button class="lab" title="#${NUM[t.id]} ${esc(t.name)}"><span class="num">${NUM[t.id]}</span><span class="dot" title="${STATUS[st].label}">${sq(st)}</span><span class="nm">${esc(t.name)}</span>${meta}</button><div class="track" style="width:${W}px">${h}</div></div>`;
  }

  function drawDeps() {
    const svg = $("#depsvg");
    if (!svg) return;
    const edges = [];
    TASKS.forEach((t) => (t.after || []).forEach((a) => {
      const hl = S.sel && (t.id === S.sel || a === S.sel);
      if ((S.deps || hl) && geom[a] && geom[t.id]) edges.push({ a: geom[a], b: geom[t.id], hl });
    }));
    let out = `<defs><marker id="ah" markerUnits="userSpaceOnUse" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>`;
    for (const e of edges) {
      const x1 = e.a.x1 + 2, y1 = e.a.y - AXH, x2 = e.b.x0 - 2, y2 = e.b.y - AXH;
      let d;
      if (x2 >= x1 + 16) { const xm = Math.round((x1 + x2) / 2); d = `M${x1} ${y1}H${xm}V${y2}H${x2}`; }
      else { const ym = y1 + (y2 >= y1 ? RH / 2 : -RH / 2); d = `M${x1} ${y1}H${x1 + 8}V${ym}H${x2 - 8}V${y2}H${x2}`; }
      out += `<path class="${e.hl ? "hl" : ""}" d="${d}" marker-end="url(#ah)"/>`;
    }
    svg.innerHTML = out;
  }

  /* ---------- drawer ---------- */
  function openDrawer(id, animate = true) {
    const t = byId[id];
    if (!t) return;
    S.sel = id;
    const same = TASKS.filter((x) => x.proj === t.proj);
    PMReport.open({
      t, STATUS, st: STATUS[t.status], proj: PROJECTS.find((p) => p.id === t.proj), fmt, asOf: ASOF,
      idle: idleOf(t), quiet: isQuiet(t), lastISO: lastOf(t), needs: needsOf(t),
      sched: futureStart(t) && (t.status === "planned" || t.status === "idea"),
      after: (t.after || []).map((i) => byId[i]).filter(Boolean), unlocks: (dependents[t.id] || []).map((i) => byId[i]).filter(Boolean),
      index: NUM[t.id], total: TASKS.length, num: NUM[t.id], count: TASKS.length, groups: [...new Set(TASKS.filter((x) => x.proj === t.proj).map((x) => x.grp))], statusKeys: STATUS_KEYS, projTasks: same.map((x) => ({ id: x.id, name: x.name })),
    }, animate);
    document.querySelectorAll(".row.task").forEach((r) => r.classList.toggle("sel", r.dataset.id === id));
    drawDeps();
  }
  function closeDrawer() {
    S.sel = null;
    $("#drawer").hidden = true;
    document.querySelectorAll(".row.task.sel").forEach((r) => r.classList.remove("sel"));
    drawDeps();
  }

  /* ---------- interactions ---------- */
  function scrollToToday(smooth) {
    const c = $("#chart");
    const LW = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--lw"), 10) || 260;
    const x = days(AX0, ASOF) * S.pxd;
    c.scrollTo({ left: Math.max(0, x - (c.clientWidth - LW) * 0.75), behavior: smooth ? "smooth" : "auto" });
  }
  function goTo(id) {
    const t = byId[id];
    if (!t) return;
    let changed = false;
    if (!S.projects.has(t.proj)) { S.projects.add(t.proj); changed = true; }
    if (S.q || S.status) { S.q = ""; S.status = null; changed = true; }
    ["p:" + t.proj, "g:" + t.proj + ":" + t.grp].forEach((k) => { if (S.collapsed.delete(k)) changed = true; });
    if (changed) store.set("collapsed", [...S.collapsed]);
    renderChart();
    openDrawer(id);
    const row = $(`.row.task[data-id="${id}"]`);
    if (row) row.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  /* ---------- changing the map: edit, move, remove, add (kept in notes.json under "plan") ---------- */
  function refreshAll(openId) {
    rebuild(); renderChart();
    if (openId && byId[openId]) { S.sel = openId; openDrawer(openId, false); }
    else if (S.sel && !byId[S.sel]) closeDrawer();
  }
  function planUpdate(id, patch) {
    const cur = byId[id]; if (!cur) return;
    const c = {};
    if (typeof patch.name === "string" && patch.name.trim()) c.name = patch.name.trim().slice(0, 120);
    if (STATUS_KEYS.includes(patch.status)) c.status = patch.status;
    if (patch.start && ISO.test(patch.start)) c.start = patch.start;
    if (patch.end && ISO.test(patch.end)) c.end = patch.end;
    if ((c.end || cur.end) < (c.start || cur.start)) c.end = c.start || cur.start;
    PMState.mutate((s) => { const p = PMState.P(s); p.edits[id] = Object.assign(p.edits[id] || {}, c); });
    refreshAll(id);
  }
  /* "number" = the number the item should have afterwards */
  function placeAt(number, skipId) {
    const order = inOrder().filter((t) => t.id !== skipId);
    const n = Math.max(1, Math.min(order.length + 1, Math.round(Number(number) || order.length + 1)));
    const target = order[n - 1] || null, last = order[order.length - 1] || null, ref = target || last;
    return { before: target ? target.id : null, proj: ref ? ref.proj : PROJECTS[0].id, grp: ref ? ref.grp : "New items", n };
  }
  function planMove(id, number) {
    const t = byId[id]; if (!t) return;
    const w = placeAt(number, id);
    PMState.mutate((s) => {
      const p = PMState.P(s), add = p.added.find((x) => x.id === id);
      if (add) { add.before = w.before; add.proj = w.proj; add.grp = w.grp; }
      else { p.moved = p.moved.filter((m) => m.id !== id); p.moved.push({ id, before: w.before, proj: w.proj, grp: w.grp }); }
    });
    refreshAll(id);
  }
  function planRemove(id) {
    const t = byId[id]; if (!t || !t.user) return;
    if (!confirm('Remove "' + t.name + '" from the map? Its notes and files stay.')) return;
    PMState.mutate((s) => { const p = PMState.P(s); p.added = p.added.filter((x) => x.id !== id); p.moved = p.moved.filter((m) => m.id !== id); delete p.edits[id]; });
    closeDrawer(); refreshAll();
  }

  function openAdd() {
    const total = TASKS.length;
    const m = document.createElement("div");
    m.className = "modal"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.setAttribute("aria-labelledby", "addt");
    m.innerHTML = `<form class="mcard" autocomplete="off">
      <h2 id="addt">Add an item</h2>
      <label>Name<input name="name" required maxlength="120" placeholder="What is it?"></label>
      <div class="mrow">
        <label>Position #<input name="pos" type="number" min="1" max="${total + 1}" placeholder="end of group"></label>
        <p class="hint" id="addhint"></p>
      </div>
      <div class="mrow" id="pg">
        <label>Project<select name="proj">${PROJECTS.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label>
        <label>Group<select name="grp"></select></label>
        <label id="ng" hidden>New group name<input name="newgrp" maxlength="60"></label>
      </div>
      <div class="mrow">
        <label>Status<select name="status">${STATUS_KEYS.map((k) => `<option value="${k}" ${k === "planned" ? "selected" : ""}>${esc(STATUS[k].label)}</option>`).join("")}</select></label>
        <label>Start<input name="start" type="date" value="${ASOF}" min="${AX0}" max="${DATA.axis.end}"></label>
        <label>End<input name="end" type="date" value="${addDays(ASOF, 6)}" min="${AX0}" max="${DATA.axis.end}"></label>
      </div>
      <label>Note (optional)<textarea name="note" rows="2" maxlength="500"></textarea></label>
      <p class="hint">Rows are numbered down the left. Type a position to put the item just before that row (it joins that row's project and group); leave it empty to add it at the end of the group you pick.</p>
      <div class="mbtn"><button type="submit" class="go">Add item</button><button type="button" data-cancel>Cancel</button></div>
    </form>`;
    document.body.append(m);
    const f = m.querySelector("form"), q = (n) => f.elements[n];
    const groupsOf = (proj) => [...new Set(TASKS.filter((t) => t.proj === proj).map((t) => t.grp))];
    const fillGroups = (proj, keep) => {
      q("grp").innerHTML = groupsOf(proj).map((g) => `<option>${esc(g)}</option>`).join("") + `<option value="__new">New group…</option>`;
      if (keep) q("grp").value = keep;
      $("#ng", m).hidden = q("grp").value !== "__new";
    };
    const sync = () => {
      const pos = q("pos").value, hint = $("#addhint", m);
      if (pos !== "") {
        const w = placeAt(pos), tgt = w.before && byId[w.before];
        q("proj").value = w.proj; fillGroups(w.proj, w.grp); q("proj").disabled = q("grp").disabled = true;
        hint.textContent = tgt ? `Goes in ${PROJECTS.find((p) => p.id === w.proj).name} › ${w.grp}, just before #${NUM[tgt.id]} "${tgt.name}".` : `Goes at the very end, in ${PROJECTS.find((p) => p.id === w.proj).name} › ${w.grp}.`;
      } else {
        q("proj").disabled = q("grp").disabled = false;
        hint.textContent = "Goes at the end of the chosen group.";
      }
    };
    fillGroups(PROJECTS[0].id); sync();
    q("proj").onchange = () => fillGroups(q("proj").value);
    q("grp").onchange = () => ($("#ng", m).hidden = q("grp").value !== "__new");
    q("pos").oninput = sync;
    const close = () => { m.remove(); document.removeEventListener("keydown", esc2); };
    const esc2 = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", esc2);
    m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-cancel]")) close(); });
    f.onsubmit = (e) => {
      e.preventDefault();
      const name = q("name").value.trim(); if (!name) return;
      let proj = q("proj").value, grp = q("grp").value === "__new" ? q("newgrp").value.trim() || "New items" : q("grp").value, before = null;
      if (q("pos").value !== "") { const w = placeAt(q("pos").value); proj = w.proj; grp = w.grp; before = w.before; }
      let start = ISO.test(q("start").value) ? q("start").value : ASOF, end = ISO.test(q("end").value) ? q("end").value : start;
      if (end < start) end = start;
      const t = { id: "u-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), proj, grp: grp.slice(0, 60), name: name.slice(0, 120), start, end, status: q("status").value, before };
      if (q("note").value.trim()) t.note = q("note").value.trim().slice(0, 500);
      PMState.mutate((s) => { PMState.P(s).added.push(t); });
      close(); refreshAll();
      goTo(t.id);
    };
    q("name").focus();
  }

  function wire() {
    $("#asof").textContent = "Snapshot " + new Date(toMs(ASOF)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    renderLegend();
    $("#addbtn").onclick = openAdd;

    $("#stats").onclick = (e) => { const b = e.target.closest("[data-f]"); if (!b) return; S.status = b.dataset.f || null; renderChart(); };
    const chart = $("#chart");
    chart.addEventListener("click", (e) => {
      const tog = e.target.closest("[data-toggle]");
      if (tog && !e.target.closest(".bar,.pin,.gap")) {
        const k = tog.dataset.toggle; S.collapsed.has(k) ? S.collapsed.delete(k) : S.collapsed.add(k);
        store.set("collapsed", [...S.collapsed]); renderChart(); return;
      }
      const el = e.target.closest("[data-id]");
      if (el) openDrawer(el.dataset.id);
    });
    const tip = $("#tip");
    chart.addEventListener("mousemove", (e) => {
      const el = e.target.closest(".bar,.pin,.gap,.lab");
      const row = el && el.closest("[data-id]");
      if (!row || !byId[row.dataset.id]) { tip.hidden = true; return; }
      const t = byId[row.dataset.id], idle = idleOf(t);
      tip.innerHTML = `<b>${esc(t.name)}</b>${STATUS[t.status].label} · ${fmt(t.start)}${t.end !== t.start ? " to " + fmt(t.end) : ""}${idle && t.status !== "done" ? `<br>Last activity ${idle} days ago` : ""}`;
      tip.hidden = false;
      const w = tip.offsetWidth;
      tip.style.left = Math.min(innerWidth - w - 8, e.clientX + 14) + "px";
      tip.style.top = e.clientY + 16 + "px";
    });
    chart.addEventListener("mouseleave", () => (tip.hidden = true));

    PMReport.init({
      host: $("#drawer"), close: closeDrawer, go: (i) => goTo(i),
      wide: () => store.get("wide", false), setWide: (w) => store.set("wide", w),
      changed: () => {}, update: planUpdate, move: planMove, remove: planRemove,
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeDrawer(); } });
    let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(renderChart, 150); });
  }

  wire();
  PMState.on("status", (m) => { const el = $("#savestate"); if (el) { el.dataset.m = m; el.textContent = { file: "Saved to notes.json", saving: "Saving…", error: "Save failed. Is serve.py running?", browser: "Browser only. Run serve.py to save to a file" }[m]; } });
  PMState.init().then(() => {
    rebuild(); renderChart();
    const fromHash = decodeURIComponent(location.hash.slice(1));
    if (byId[fromHash]) openDrawer(fromHash); else if (S.sel) openDrawer(S.sel);
  });
  PMState.on("external", (why) => { if (why === "saved") return; rebuild(); renderChart(); if (S.sel && byId[S.sel]) openDrawer(S.sel, false); });
  if (matchMedia("(max-width:700px)").matches && S.pxd > 12) S.pxd = 8;
  renderChart();
  scrollToToday(false);
  window.__pm = { S, goTo, renderChart };
})();

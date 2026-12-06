"use strict";
/* Hull Designer (an app in HomeDrop's Apps tab): a web version of Gregg Carlson's "Hulls" for hard-chine plywood boats.
   Page code only; the maths is in hulls-core.js. Uses el / load / mutate / toast / err from app.js. */
(function () {
  const HC = window.HullCore;
  const VIEWS = [["section", "Section"], ["profile", "Profile"], ["plan", "Plan"], ["3d", "3D"]];
  const PAGES = [["patterns", "Patterns"], ["sheets", "Sheets"], ["data", "Data"], ["about", "History"]];
  const HINT = {
    section: "Looking from behind the boat. Drag a square to move that point sideways and up. Pick a bulkhead above to highlight it.",
    profile: "The side view, bow on the left. Drag a point up or down; the three middle bulkheads stay flat and slide fore and aft as a whole (unless locked).",
    plan: "The view from above, bow on the left. Drag a point across or along; the plan shows both sides of the boat.",
    "3d": "Drag to turn the boat, scroll to zoom. Arrow keys also turn it. Shaded shows the flat panels you will cut.",
    patterns: "Every panel flattened out to its true shape, in inches. Sheer, chine and keel panels are cut twice (once flipped for the other side).",
    sheets: "A rough lay-out of the pieces on plywood sheets (tilted boxes, not tight puzzle-fitting). Long pieces need a splice: they show in red.",
    about: "Who made the original program, and where this version came from.",
    data: "Every point of the five main bulkheads. Type a number, or inches and eighths like 5-4 (5 1/2) or 5-0+ (5 1/16).",
  };
  const SIDE = ["Stem", "Bulkhead 2", "Bulkhead 3", "Bulkhead 4", "Transom"];
  const CSSV = ["--ink", "--card", "--paper", "--line", "--acc", "--teal", "--mustard", "--sage", "--mute"];

  function mount(root, opts) {
    opts = opts || {};
    const S = {
      h: HC.starter(), name: "Skiff", saveId: null, view: "section", bh: 2, sel: null, units: "dec",
      vp: { section: { z: 1, pu: 0, pv: 0 }, profile: { z: 1, pu: 0, pv: 0 }, plan: { z: 1, pu: 0, pv: 0 } },
      cam: { yaw: 58, pitch: 22, z: 1 }, shaded: true, spin: false, fold: false,
      light: { on: false, az: -40, el: 45, bright: 90, amb: 30, shine: 35, warm: true },
      water: { show: true, mode: "load", load: 400, wl: 3, heel: 0, pitch: 0, salt: false },
      sheet: { len: 96, wid: 48, deck: false },
      hist: [], pos: -1, opened: [], lib: null, showLib: false, raf: 0,
    };
    const P = {};          // palette read from the theme at draw time
    const q = {};          // element handles

    /* ---------- number display ---------- */
    const fd = (v) => S.units === "eighths" ? HC.toEighths(v) : S.units === "mm" ? String(Math.round(v * 25.4 * 10) / 10) : String(Math.round(v * 100) / 100);
    const pd = (t) => { if (S.units === "mm") { const v = parseFloat(t); return isFinite(v) ? v / 25.4 : NaN; } return HC.parseDim(t); };
    const unitName = () => S.units === "mm" ? "mm" : "in";
    const wt = (lb) => S.units === "mm" ? (lb * 0.45359).toFixed(1) + " kg" : lb.toFixed(1) + " lb";
    const vol = (cuIn) => S.units === "mm" ? (cuIn * 0.016387).toFixed(1) + " L" : Math.round(cuIn).toLocaleString() + " in³";

    /* ---------- history + draft ---------- */
    const snap = () => JSON.stringify({ h: S.h, name: S.name });
    function commit() {
      const s = snap();
      if (S.hist[S.pos] === s) return;
      S.hist = S.hist.slice(0, S.pos + 1); S.hist.push(s); if (S.hist.length > 80) S.hist.shift(); S.pos = S.hist.length - 1;
      try { localStorage.setItem("hd.hull.draft", JSON.stringify({ name: S.name, id: S.saveId, text: HC.serialize(S.h) })); } catch { /* private mode */ }
      syncUndo();
    }
    function restore(i) {
      if (i < 0 || i >= S.hist.length) return;
      S.pos = i; const o = JSON.parse(S.hist[i]); S.h = o.h; S.name = o.name; S.sel = null;
      q.name.value = S.name; syncPanel(); redraw(); syncUndo();
    }
    const syncUndo = () => { if (q.undo) { q.undo.disabled = S.pos <= 0; q.redo.disabled = S.pos >= S.hist.length - 1; } };

    /* ---------- loading a design into the editor ---------- */
    function setHull(h, name, id) {
      S.h = h; S.name = name || "Untitled hull"; S.saveId = id || null; S.sel = null;
      S.bh = Math.min(S.bh, 4);
      for (const k of ["section", "profile", "plan"]) S.vp[k] = { z: 1, pu: 0, pv: 0 };
      S.water.load = Math.max(1, Math.round(defaultLoad(h)));
      q.name.value = S.name; S.hist = []; S.pos = -1; commit(); syncPanel(); redraw();
    }
    const defaultLoad = (h) => { const b = HC.bounds(h); return b.loa * b.beam * b.depth * HC.FRESH * 0.07; };   // a light load to start with

    /* ---------- palette + canvas sizing ---------- */
    function palette() {
      const cs = getComputedStyle(root);
      CSSV.forEach((v) => { P[v] = (cs.getPropertyValue(v) || "").trim() || "#888"; });
      return P;
    }
    function size(cv) {
      const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      const W = Math.max(8, Math.round(r.width)), Hh = Math.max(8, Math.round(r.height));
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
      const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { ctx, W, H: Hh };
    }
    const chineColor = (c) => [P["--acc"], P["--teal"], P["--mustard"], P["--ink"], P["--sage"]][c % 5];
    const bhColor = (b) => [P["--teal"], P["--acc"], P["--mustard"], P["--ink"], P["--sage"]][b];
    function rgb(css) {
      const c = document.createElement("canvas").getContext("2d"); c.fillStyle = css; const v = c.fillStyle;
      if (v[0] === "#") return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
      const m = /(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(v); return m ? [+m[1], +m[2], +m[3]] : [128, 128, 128];
    }

    /* ---------- the three flat views ---------- */
    function frame(view, W, Hh, small) {
      const b = HC.bounds(S.h), pad = small ? 7 : 34;
      let u0, u1, v0, v1;
      if (view === "section") { const m = Math.max(b.maxX, 0.5); u0 = -m; u1 = m; v0 = Math.min(0, b.minY); v1 = b.maxY; }
      else if (view === "profile") { u0 = b.minZ; u1 = b.maxZ; v0 = Math.min(0, b.minY); v1 = b.maxY; }
      else { u0 = b.minZ; u1 = b.maxZ; v0 = -Math.max(b.maxX, 0.5); v1 = Math.max(b.maxX, 0.5); }
      const vp = S.vp[view], du = Math.max(u1 - u0, 1e-3), dv = Math.max(v1 - v0, 1e-3);
      const s = Math.min((W - 2 * pad) / du, (Hh - 2 * pad) / dv) * vp.z;
      const uc = (u0 + u1) / 2 + vp.pu, vc = (v0 + v1) / 2 + vp.pv;
      return { s, X: (u) => W / 2 + (u - uc) * s, Y: (v) => Hh / 2 - (v - vc) * s, U: (px) => (px - W / 2) / s + uc, V: (py) => (Hh / 2 - py) / s + vc };
    }
    const poly = (ctx, pts, close) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); if (close) ctx.closePath(); ctx.stroke(); };
    const waterLine = (view, z0) => {      // the water surface as a line in the flat views
      const w = S.hy; if (!w || !S.water.show) return null;
      const th = S.water.heel * Math.PI / 180, ph = S.water.pitch * Math.PI / 180;
      const a = -Math.sin(th), b = Math.cos(th) * Math.cos(ph), c = -Math.cos(th) * Math.sin(ph), d = b * w.wl + c * (HC.bounds(S.h).minZ + HC.bounds(S.h).maxZ) / 2;
      return { a, b, c, d };
    };
    function draw2D(cv, view, small) {
      const { ctx, W, H } = size(cv); const f = frame(view, W, H, small);
      ctx.clearRect(0, 0, W, H);
      const h = S.h, hits = []; cv._hits = hits; cv._f = f;
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      // ground / centre lines
      ctx.strokeStyle = P["--mute"]; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
      if (view === "section") { poly(ctx, [[f.X(0), 0], [f.X(0), H]]); poly(ctx, [[0, f.Y(0)], [W, f.Y(0)]]); }
      else if (view === "profile") poly(ctx, [[0, f.Y(0)], [W, f.Y(0)]]);
      else poly(ctx, [[0, f.Y(0)], [W, f.Y(0)]]);
      ctx.setLineDash([]);
      const sx = (p, mir) => [f.X(view === "section" ? (mir ? -p[0] : p[0]) : p[2]), f.Y(view === "section" ? p[1] : view === "profile" ? p[1] : (mir ? -p[0] : p[0]))];
      const lw = small ? 1 : 1.6;
      if (view === "section") {
        for (let b = 0; b < 13; b++) {
          if (b % 3 === 0) continue;
          ctx.strokeStyle = P["--mute"]; ctx.globalAlpha = 0.45; ctx.lineWidth = 1;
          for (const m of [false, true]) poly(ctx, h.virt[b].map((p) => sx(p, m)));
        }
        ctx.globalAlpha = 1;
        const order = [0, 1, 2, 3, 4].filter((b) => b !== S.bh).concat(S.bh);
        for (const b of order) {
          const on = b === S.bh; ctx.strokeStyle = bhColor(b); ctx.lineWidth = on ? lw + 1.4 : lw; ctx.globalAlpha = on || small ? 1 : 0.85;
          for (const m of [false, true]) poly(ctx, h.main[b].map((p) => sx(p, m)));
          const bot = [sx(h.main[b][0], false), sx(h.main[b][0], true)]; poly(ctx, bot);
        }
        ctx.globalAlpha = 1;
      } else {
        h.virt[0].forEach((_, c) => {
          ctx.strokeStyle = chineColor(c); ctx.lineWidth = c === h.n - 1 ? lw + 0.6 : lw;
          for (const m of view === "plan" ? [false, true] : [false]) poly(ctx, h.virt.map((s) => sx(s[c], m)));
        });
        ctx.strokeStyle = P["--mute"]; ctx.lineWidth = 1; ctx.globalAlpha = 0.6;
        for (let b = 0; b < 13; b++) {
          const on = b % 3 === 0; if (!on && small) continue; ctx.globalAlpha = on ? 0.75 : 0.25; ctx.setLineDash(on ? [] : [2, 3]);
          for (const m of view === "plan" ? [false, true] : [false]) poly(ctx, h.virt[b].map((p) => sx(p, m)));
        }
        ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
      // waterline
      const wl = waterLine(view);
      if (wl && !small) {
        ctx.strokeStyle = P["--teal"]; ctx.lineWidth = 2; ctx.setLineDash([8, 4]);
        if (view === "profile") { const z0 = HC.bounds(h).minZ, z1 = HC.bounds(h).maxZ, yy = (z) => (wl.d - wl.c * z) / wl.b; poly(ctx, [[f.X(z0), f.Y(yy(z0))], [f.X(z1), f.Y(yy(z1))]]); }
        else if (view === "section") { const zz = HC.meanZ(h, S.bh), m = Math.max(HC.bounds(h).maxX, 1) * 1.3, yy = (x) => (wl.d - wl.c * zz - wl.a * x) / wl.b; poly(ctx, [[f.X(-m), f.Y(yy(-m))], [f.X(m), f.Y(yy(m))]]); }
        ctx.setLineDash([]);
      }
      // nodes
      if (!small) {
        for (let b = 0; b < 5; b++) for (let c = 0; c < h.n; c++) {
          const p = h.main[b][c], pt = sx(p, false), on = S.sel && S.sel.bh === b && S.sel.c === c;
          hits.push({ bh: b, c, x: pt[0], y: pt[1] });
          const live = view !== "section" || b === S.bh;
          ctx.fillStyle = on ? P["--acc"] : P["--card"]; ctx.strokeStyle = P["--ink"]; ctx.lineWidth = on ? 2.5 : 1.5;
          const r = on ? 6.5 : live ? 4.5 : 3;
          ctx.beginPath(); ctx.rect(pt[0] - r, pt[1] - r, 2 * r, 2 * r); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = P["--mute"]; ctx.font = "12px " + getComputedStyle(root).fontFamily; ctx.textAlign = "left";
        if (view === "profile" || view === "plan") { ctx.fillText("◀ BOW", 8, 16); ctx.textAlign = "right"; ctx.fillText("STERN ▶", W - 8, 16); }
        if (view === "section") { ctx.textAlign = "left"; ctx.fillText("Looking from behind  ·  centre line dashed", 8, 16); }
      }
    }

    /* ---------- 3D ---------- */
    function proj(W, H) {
      const b = HC.bounds(S.h), cx = (b.maxX + b.minX) / 2 * 0, cy = (b.maxY + b.minY) / 2, cz = (b.minZ + b.maxZ) / 2;
      const ya = S.cam.yaw * Math.PI / 180, pa = S.cam.pitch * Math.PI / 180, cyw = Math.cos(ya), syw = Math.sin(ya), cp = Math.cos(pa), sp = Math.sin(pa);
      const rot = (p) => {
        const x = p[0] - cx, y = p[1] - cy, z = p[2] - cz;
        const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
        return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
      };
      // fit using the extreme corners
      let m = 1e-6; const r = Math.hypot(b.maxX, (b.maxY - b.minY) / 2, (b.maxZ - b.minZ) / 2);
      const s = Math.min(W * 0.44, H * 0.62) / Math.max(r, m) * S.cam.z;
      return { rot, s, X: (v) => W / 2 + v[0] * s, Y: (v) => H / 2 - v[1] * s };
    }
    const lightVec = () => { const a = S.light.az * Math.PI / 180, e = S.light.el * Math.PI / 180; return [Math.cos(e) * Math.sin(a), Math.cos(e) * Math.cos(a), Math.sin(e)]; };
    function draw3D(cv, small) {
      const { ctx, W, H } = size(cv); ctx.clearRect(0, 0, W, H);
      const h = S.h, pr = proj(W, H), sp = (p) => { const v = pr.rot(p); return [pr.X(v), pr.Y(v), v[2]]; };
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      const mir = (p) => [-p[0], p[1], p[2]];
      const bd = HC.bounds(h), w = S.hy, showWater = !small && w && S.water.show;
      // the water surface:  a*x + b*y + c*z = d
      const th = S.water.heel * Math.PI / 180, ph = S.water.pitch * Math.PI / 180;
      const wa = -Math.sin(th), wb = Math.cos(th) * Math.cos(ph), wc = -Math.cos(th) * Math.sin(ph), wd = w ? wb * w.wl + wc * (bd.minZ + bd.maxZ) / 2 : 0;
      const side = (p) => wa * p[0] + wb * p[1] + wc * p[2] - wd;          // below the water when negative
      const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      const clip = (pts, keepBelow) => {                                    // the part of a polygon on one side of the water
        const out = [];
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length], fp = side(p) * (keepBelow ? 1 : -1), fq = side(q) * (keepBelow ? 1 : -1);
          if (fp <= 0) out.push(p);
          if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) out.push(lerp(p, q, fp / (fp - fq)));
        }
        return out;
      };
      const layers = [[], []];                                              // 0: under the water, 1: above it
      const base = rgb(P["--teal"]), alt = rgb(P["--sage"]);
      /* one flat face, shaded, split at the waterline so the water never cuts through it */
      const face = (pts, col) => {
        const R = pts.map((p) => pr.rot(p)); let nx = 0, ny = 0, nz = 0;
        for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
        const nl = Math.hypot(nx, ny, nz); if (nl < 1e-9) return;
        let out, nn = [nx / nl, ny / nl, nz / nl];
        if (S.light.on) {
          if (nn[2] < 0) nn = nn.map((v) => -v);                            // use the face that looks at us
          const L = lightVec(), dif = Math.max(0, nn[0] * L[0] + nn[1] * L[1] + nn[2] * L[2]);
          const hv = [L[0], L[1], L[2] + 1], hl = Math.hypot(...hv), spec = Math.pow(Math.max(0, (nn[0] * hv[0] + nn[1] * hv[1] + nn[2] * hv[2]) / hl), 6 + S.light.shine * 0.8) * S.light.shine / 100;
          const k = S.light.amb / 100 + S.light.bright / 100 * dif, tint = S.light.warm ? [1, 0.93, 0.8] : [1, 1, 1];
          out = col.map((v, i) => Math.round(HC.clamp(v * k * tint[i] + 255 * spec * tint[i], 0, 255)));
        } else { const lit = 0.45 + 0.55 * Math.abs((nx * -0.3 + ny * 0.7 + nz * 0.65) / nl); out = col.map((v) => Math.round(v * lit)); }
        const put = (poly3, layer) => { if (poly3.length < 3) return; const r = poly3.map((p) => pr.rot(p)); layers[layer].push({ z: r.reduce((t, v) => t + v[2], 0) / r.length, pts: r.map((v) => [pr.X(v), pr.Y(v)]), col: out }); };
        if (!showWater) put(pts, 1);
        else { const fs = pts.map(side); if (fs.every((v) => v <= 0)) put(pts, 0); else if (fs.every((v) => v >= 0)) put(pts, 1); else { put(clip(pts, true), 0); put(clip(pts, false), 1); } }
      };
      const drawLayer = (l) => {
        l.sort((p, q) => p.z - q.z);                                        // far faces first
        ctx.lineWidth = 0.8; ctx.strokeStyle = P["--ink"];
        l.forEach((t) => { ctx.fillStyle = "rgb(" + t.col.join(",") + ")"; ctx.beginPath(); t.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1; });
      };
      /* where the water plane meets the skin: line segments, chained into loops */
      const waterLoops = () => {
        const segs = [], tri = (A, B, C) => {
          const v = [A, B, C], fv = v.map(side), pts = [];
          for (let e = 0; e < 3; e++) { const p = v[e], q = v[(e + 1) % 3], fp = fv[e], fq = fv[(e + 1) % 3]; if ((fp < 0 && fq >= 0) || (fp >= 0 && fq < 0)) pts.push(lerp(p, q, fp / (fp - fq))); }
          if (pts.length === 2) segs.push(pts);
        };
        for (let c = 0; c < h.n - 1; c++) for (let i = 0; i < 12; i++) for (const m of [false, true]) {
          const f = (p) => (m ? mir(p) : p), A = f(h.virt[i][c]), B = f(h.virt[i][c + 1]), A2 = f(h.virt[i + 1][c]), B2 = f(h.virt[i + 1][c + 1]);
          tri(A, B, A2); tri(B, B2, A2);
        }
        if (Math.max(...h.virt.map((s) => s[0][0])) > 0.25) for (let i = 0; i < 12; i++) { const A = h.virt[i][0], B = mir(A), A2 = h.virt[i + 1][0], B2 = mir(A2); tri(A, B, A2); tri(B, B2, A2); }
        for (const i of [0, 12]) {                                        // the transom and stem close the loop (a blade-thin stem has no face)
          const ring = h.virt[i].concat(h.virt[i].slice().reverse().map(mir));
          for (let k = 1; k < ring.length - 1; k++) if (ring[0][0] > 0.05 || ring[k][0] > 0.05 || ring[k + 1][0] > 0.05) tri(ring[0], ring[k], ring[k + 1]);
        }
        const key = (p) => p.map((v) => Math.round(v * 250)).join(","), at = new Map();
        segs.forEach((s, i) => s.forEach((p) => { const k = key(p); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }));
        const used = new Array(segs.length).fill(false), loops = [];
        for (let i = 0; i < segs.length; i++) {
          if (used[i]) continue; used[i] = true;
          const loop = [segs[i][0], segs[i][1]];
          for (;;) {
            const k = key(loop[loop.length - 1]), nxt = (at.get(k) || []).find((j) => !used[j]);
            if (nxt === undefined) break;
            used[nxt] = true; const s = segs[nxt];
            loop.push(key(s[0]) === k ? s[1] : s[0]);
          }
          loops.push(loop);
        }
        return loops;
      };
      const drawWater = () => {
        const loops = waterLoops(), mx = bd.maxX * 1.3 + 2, yy = (x, z) => (wd - wa * x - wc * z) / wb;
        ctx.beginPath();
        [[-mx, bd.minZ - 4], [mx, bd.minZ - 4], [mx, bd.maxZ + 4], [-mx, bd.maxZ + 4]].forEach(([x, z], i) => { const p = sp([x, yy(x, z), z]); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
        ctx.closePath();
        loops.forEach((l) => { l.forEach((p, i) => { const s = sp(p); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.closePath(); });
        ctx.fillStyle = "#2a8cff"; ctx.globalAlpha = 0.2; ctx.fill("evenodd"); ctx.globalAlpha = 1;      // water, with a hole where the boat sits
        ctx.strokeStyle = "#1f7bff"; ctx.lineWidth = 3; loops.forEach((l) => poly(ctx, l.map(sp), false));   // the water line on the hull
      };
      if (S.shaded) {
        for (let c = 0; c < h.n - 1; c++) for (let i = 0; i < 12; i++) for (const m of [false, true]) {
          const f = (p) => (m ? mir(p) : p);
          face([f(h.virt[i][c]), f(h.virt[i + 1][c]), f(h.virt[i + 1][c + 1]), f(h.virt[i][c + 1])], c % 2 ? alt : base);
        }
        if (Math.max(...h.virt.map((s) => s[0][0])) > 0.25) for (let i = 0; i < 12; i++) face([h.virt[i][0], h.virt[i + 1][0], mir(h.virt[i + 1][0]), mir(h.virt[i][0])], base);
        for (const i of [12, 0]) {                                          // the transom (and the stem, if it has any width)
          const ring = h.virt[i].map((p) => p).concat(h.virt[i].slice().reverse().map(mir));
          face(ring, alt);
        }
        const up = pr.rot([wa, wb, wc]), o = pr.rot([0, 0, 0]), fromBelow = showWater && up[2] - o[2] < 0;   // is the camera under the water?
        const order = fromBelow ? [1, 0] : [0, 1];                           // draw the far side of the water first
        drawLayer(layers[order[0]]);
        if (showWater) drawWater();
        drawLayer(layers[order[1]]);
      }
      for (let c = 0; c < h.n; c++) {
        ctx.strokeStyle = S.shaded ? P["--ink"] : chineColor(c); ctx.lineWidth = small ? 1 : c === h.n - 1 ? 2.2 : 1.6;
        for (const m of [false, true]) poly(ctx, h.virt.map((s) => sp(m ? mir(s[c]) : s[c])));
      }
      if (!S.shaded) {
        ctx.strokeStyle = P["--mute"]; ctx.lineWidth = 1; ctx.globalAlpha = 0.6;
        for (let b = 0; b < 13; b++) poly(ctx, h.virt[b].map((p) => sp(p)).concat(h.virt[b].slice().reverse().map((p) => sp(mir(p)))));
        ctx.globalAlpha = 1;
        if (showWater) drawWater();
      } else if (showWater) {                                              // keep the blue line crisp over the outlines
        ctx.strokeStyle = "#1f7bff"; ctx.lineWidth = 3; waterLoops().forEach((l) => poly(ctx, l.map(sp), false));
      }
      if (!small && S.light.on) {                         // a little dial showing where the light comes from
        const L = lightVec(), cx = 46, cy = 46, r = 28;
        ctx.strokeStyle = P["--ink"]; ctx.fillStyle = P["--card"]; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = P["--mustard"]; ctx.beginPath(); ctx.arc(cx + L[0] * r * 0.8, cy - L[1] * r * 0.8, 6 + L[2] * 3, 0, 7); ctx.fill(); ctx.stroke();
      }
    }

    /* ---------- main drawing ---------- */
    function redraw() {
      if (S.raf) return;
      S.raf = requestAnimationFrame(() => { S.raf = 0; paint(); });
    }
    function paint() {
      if (!root.isConnected) return;
      palette();
      S.hy = HC.hydro(S.h, S.water.mode === "load" ? { load: S.water.load, heel: S.water.heel, pitch: S.water.pitch, salt: S.water.salt } : { wl: S.water.wl, heel: S.water.heel, pitch: S.water.pitch, salt: S.water.salt });
      VIEWS.forEach(([v]) => { const cv = q.thumb[v]; if (v === "3d") draw3D(cv, true); else draw2D(cv, v, true); });
      if (S.view === "3d") draw3D(q.main, false); else if (S.view in S.vp) draw2D(q.main, S.view, false);
      paintReadouts();
      paintSelBar();
    }
    function paintReadouts() {
      const b = HC.bounds(S.h);
      q.size.textContent = "Length " + fd(b.loa) + "  ·  Beam " + fd(b.beam) + "  ·  Depth " + fd(b.depth) + " " + unitName();
      const w = S.hy; if (!w) return;
      const rows = [
        ["Displacement", vol(w.vol) + "  =  " + wt(w.weight)],
        ["Water height (mid-hull)", w.sinks ? "over the sheer: it sinks" : fd(w.wl) + " " + unitName() + " above the keel"],
        ["Draft", fd(w.draft) + " " + unitName()],
        ["Waterline length / beam", fd(w.lwl) + " / " + fd(w.bwl) + " " + unitName()],
        ["Block coefficient", w.cbk ? w.cbk.toFixed(2) : "n/a"],
        ["Centre of buoyancy", "z " + fd(w.cb[2]) + "  y " + fd(w.cb[1]) + "  x " + fd(w.cb[0])],
        ["Centre of gravity (hull volume)", "z " + fd(w.cg[2]) + "  y " + fd(w.cg[1])],
      ];
      if (S.water.heel) rows.push(["Righting arm", fd(w.gz) + " " + unitName() + (w.gz < 0 ? "  (tipping it further)" : ""), w.gz < 0 ? "bad" : ""], ["Righting moment", Math.round(w.weight * w.gz * (S.units === "mm" ? 0.0115 : 1)) + (S.units === "mm" ? " kg·m" : " lb·in")]);
      q.hydro.replaceChildren(...rows.map(([k, v, cl]) => el("div", { class: "hd-kv" + (cl ? " " + cl : "") }, el("span", {}, k), el("b", {}, v))));
    }

    /* ---------- the selected node bar ---------- */
    function paintSelBar() {
      const bar = q.sel; if (!S.sel) { bar.hidden = true; return; }
      bar.hidden = false;
      const p = S.h.main[S.sel.bh][S.sel.c];
      q.selTitle.textContent = SIDE[S.sel.bh] + ", chine " + (S.sel.c + 1) + (S.sel.c === 0 ? " (keel)" : S.sel.c === S.h.n - 1 ? " (sheer)" : "");
      ["x", "y", "z"].forEach((k, i) => { if (document.activeElement !== q["s" + k]) q["s" + k].value = fd(p[i]); });
    }

    /* ---------- pointer: drag nodes, pan, zoom ---------- */
    function wire(cv) {
      const ptrs = new Map(); let drag = null, pinch = null;
      cv.tabIndex = 0;
      const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      cv.addEventListener("pointerdown", (e) => {
        cv.focus({ preventScroll: true }); cv.setPointerCapture(e.pointerId);
        const p = pos(e); ptrs.set(e.pointerId, p);
        if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: cam().z }; drag = null; return; }
        if (S.view === "3d") { drag = { kind: "rot", p, yaw: S.cam.yaw, pitch: S.cam.pitch }; S.spin = false; return; }
        const hit = nearest(p, e.pointerType === "touch" ? 26 : 14);
        if (hit) { S.sel = { bh: hit.bh, c: hit.c }; S.bh = hit.bh; syncBhChips(); drag = { kind: "node", moved: false }; }
        else { S.sel = null; drag = { kind: "pan", p, pu: S.vp[S.view].pu, pv: S.vp[S.view].pv }; }
        redraw();
      });
      cv.addEventListener("pointermove", (e) => {
        if (!ptrs.has(e.pointerId)) return;
        const p = pos(e); ptrs.set(e.pointerId, p);
        if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; cam().z = HC.clamp(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, 0.3, 12); redraw(); return; }
        if (!drag) return;
        if (drag.kind === "rot") { S.cam.yaw = drag.yaw + (p[0] - drag.p[0]) * 0.5; S.cam.pitch = HC.clamp(drag.pitch + (p[1] - drag.p[1]) * 0.5, -89, 89); redraw(); }
        else if (drag.kind === "pan") { const f = cv._f; S.vp[S.view].pu = drag.pu - (p[0] - drag.p[0]) / f.s; S.vp[S.view].pv = drag.pv + (p[1] - drag.p[1]) / f.s; redraw(); }
        else if (drag.kind === "node") { dragNode(p); drag.moved = true; }
      });
      const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (drag && drag.kind === "node" && drag.moved) commit(); if (!ptrs.size) drag = null; };
      cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      cv.addEventListener("wheel", (e) => {
        e.preventDefault();
        const k = Math.exp(-e.deltaY * 0.0015);
        if (S.view === "3d") { S.cam.z = HC.clamp(S.cam.z * k, 0.3, 12); redraw(); return; }
        const vp = S.vp[S.view], p = pos(e), f0 = cv._f, u = f0.U(p[0]), v = f0.V(p[1]);
        vp.z = HC.clamp(vp.z * k, 0.4, 40);
        const f1 = frame(S.view, cv._f ? cv.clientWidth : 1, cv.clientHeight, false);
        vp.pu += u - f1.U(p[0]); vp.pv += v - f1.V(p[1]); redraw();
      }, { passive: false });
      cv.addEventListener("keydown", onKey);
    }
    const cam = () => (S.view === "3d" ? S.cam : S.vp[S.view]);
    function nearest(p, r) {
      let best = null, bd = r * r;
      for (const t of q.main._hits || []) {
        const d = (t.x - p[0]) ** 2 + (t.y - p[1]) ** 2;
        const live = S.view !== "section" || t.bh === S.bh, w = live ? d : d * 4;
        if (w < bd) { bd = w; best = t; }
      }
      return best;
    }
    function dragNode(p) {
      const f = q.main._f, { bh, c } = S.sel, n = S.h.main[bh][c], u = f.U(p[0]), v = f.V(p[1]), r2 = (t) => Math.round(t * 100) / 100;
      if (S.view === "section") HC.moveNode(S.h, bh, c, Math.abs(r2(u)), r2(v));
      else if (S.view === "profile") HC.moveNode(S.h, bh, c, n[0], r2(v), r2(u));
      else if (S.view === "plan") HC.moveNode(S.h, bh, c, Math.abs(r2(v)), n[1], r2(u));
      redraw();
    }
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); restore(S.pos + (e.shiftKey ? 1 : -1)); return; }
      if (!/^Arrow/.test(e.key)) return;
      e.preventDefault();
      if (S.view === "3d") {
        const d = e.shiftKey ? 15 : 5;
        if (e.key === "ArrowLeft") S.cam.yaw -= d; if (e.key === "ArrowRight") S.cam.yaw += d;
        if (e.key === "ArrowUp") S.cam.pitch = Math.min(89, S.cam.pitch + d); if (e.key === "ArrowDown") S.cam.pitch = Math.max(-89, S.cam.pitch - d);
        redraw(); return;
      }
      if (!S.sel) return;
      const st = e.shiftKey ? 1 : e.altKey ? 0.0625 : 0.125, n = S.h.main[S.sel.bh][S.sel.c];
      const dx = e.key === "ArrowRight" ? st : e.key === "ArrowLeft" ? -st : 0, dy = e.key === "ArrowUp" ? st : e.key === "ArrowDown" ? -st : 0;
      const { bh, c } = S.sel;
      if (S.view === "section") HC.moveNode(S.h, bh, c, n[0] + dx, n[1] + dy);
      else if (S.view === "profile") HC.moveNode(S.h, bh, c, n[0], n[1] + dy, n[2] + dx);
      else if (S.view === "plan") HC.moveNode(S.h, bh, c, n[0] + dy, n[1], n[2] + dx);
      commit(); redraw();
    }

    /* ---------- side panel: hull ---------- */
    function syncBhChips() { (q.bhChips || []).forEach((b, i) => b.setAttribute("aria-pressed", String(i === S.bh))); }
    function syncPanel() {
      const h = S.h;
      q.chines.value = String(h.n);
      q.stations.forEach((inp, i) => { if (document.activeElement !== inp) inp.value = fd(HC.meanZ(h, i)); });
      q.lock.checked = !!h.lock;
      q.loa.value = fd(HC.bounds(h).loa);
      q.unitName.forEach((e) => { e.textContent = unitName(); });
      q.info.value = h.info; q.designer.value = h.designer; q.email.value = h.email; q.date.value = h.date;
      q.autospline.checked = !!h.auto;
      ["load", "wl", "heel", "pitch"].forEach((k) => {
        if (document.activeElement !== q["w" + k]) q["w" + k].value = k === "wl" ? fd(S.water.wl) : k === "load" && S.units === "mm" ? (S.water.load * 0.45359).toFixed(1) : String(Math.round(S.water[k] * 100) / 100);
      });
      q.rheel.value = String(S.water.heel); q.rpitch.value = String(S.water.pitch);
      q.wmode.value = S.water.mode; q.salt.checked = S.water.salt; q.wshow.checked = S.water.show;
      q.loadRow.hidden = S.water.mode !== "load"; q.wlRow.hidden = S.water.mode === "load";
      q.loadUnit.textContent = S.units === "mm" ? "kg" : "lb";
      q.units.value = S.units; syncBhChips(); syncUndo();
      if (PAGES.some(([v]) => v === S.view)) buildPage();
    }
    const numField = (id, label, onSet, extra) => {
      const inp = el("input", { type: "text", inputmode: "decimal", id: "hd-" + id, "aria-label": label, autocomplete: "off", ...(extra || {}) });
      inp.addEventListener("change", () => onSet(inp));
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") inp.blur(); });
      return inp;
    };
    function field(label, inp, unit) {
      const u = el("span", { class: "hd-u" }); if (unit) { u.textContent = unit; q.unitName.push(u); }
      return el("label", { class: "hd-f" }, el("span", { class: "hd-fl" }, label), el("span", { class: "hd-fi" }, inp, u));
    }

    /* ---------- pages (DOM, not canvas) ---------- */
    function buildPage() {
      const box = q.page; palette();
      if (S.view === "patterns") box.replaceChildren(patternsPage());
      else if (S.view === "sheets") box.replaceChildren(sheetsPage());
      else if (S.view === "data") box.replaceChildren(dataPage());
      else if (S.view === "about") box.replaceChildren(aboutPage());
    }
    const svgNS = "http://www.w3.org/2000/svg";
    const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(svgNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.append(e); return e; };
    function pieceSvg(p, wIn) {
      const [w, h] = p.size, pad = 2;
      const svg = svgEl("svg", { viewBox: [-pad, -pad, w + 2 * pad, h + 2 * pad].join(" "), class: "hd-piece", role: "img", "aria-label": p.name, preserveAspectRatio: "xMidYMid meet" });
      svg.style.aspectRatio = (w + 2 * pad) + " / " + (h + 2 * pad);
      svgEl("polygon", { points: p.poly.map((a) => a[0].toFixed(2) + "," + (h - a[1]).toFixed(2)).join(" "), class: "hd-cut" }, svg);
      (p.marks || []).forEach((m) => svgEl("line", { x1: m.a[0].toFixed(2), y1: (h - m.a[1]).toFixed(2), x2: m.b[0].toFixed(2), y2: (h - m.b[1]).toFixed(2), class: "hd-mark" }, svg));
      if (p.centre !== undefined) svgEl("line", { x1: p.centre, y1: 0, x2: p.centre, y2: h, class: "hd-mark" }, svg);
      return svg;
    }
    function patternsPage() {
      const pcs = HC.patterns(S.h);
      const grid = el("div", { class: "hd-pieces" });
      pcs.forEach((p) => {
        const meta = p.A ? "Edges " + fd(p.chineLen[0]) + " and " + fd(p.chineLen[1]) + " " + unitName() : "";
        grid.append(el("figure", { class: "hd-fig" + (p.optional ? " opt" : "") },
          pieceSvg(p),
          el("figcaption", {}, el("b", {}, p.name + (p.qty > 1 ? "  ×" + p.qty : "") + (p.optional ? "  (optional)" : "")), el("span", {}, fd(p.size[0]) + " × " + fd(p.size[1]) + " " + unitName()), meta ? el("span", {}, meta) : "")));
      });
      return el("div", {},
        el("div", { class: "row hd-dl" },
          dlBtn("Pieces: DXF", () => { const n = HC.nest(pcs, { sheetLen: S.sheet.len, sheetWid: S.sheet.wid, deck: S.sheet.deck }); download(fileBase() + "-patterns.dxf", HC.dxfPatterns(n), "application/dxf"); }),
          dlBtn("Offsets list (text)", () => download(fileBase() + "-offsets.txt", HC.offsetsText(S.h, pcs), "text/plain")),
          dlBtn("Hull in 3D: DXF", () => download(fileBase() + "-3d.dxf", HC.dxf3d(S.h), "application/dxf"))),
        grid);
    }
    const dlBtn = (t, fn) => el("button", { type: "button", class: "p small", onclick: fn }, t);
    function sheetsPage() {
      const pcs = HC.patterns(S.h), nest = HC.nest(pcs, { sheetLen: S.sheet.len, sheetWid: S.sheet.wid, deck: S.sheet.deck });
      const sz = (k, label) => field(label, numField("sh-" + k, label, (i) => { const v = parseFloat(i.value); if (v > 4) { S.sheet[k] = v; buildPage(); } }, { value: String(S.sheet[k]) }), "in");
      const dk = el("input", { type: "checkbox", id: "hd-deck", ...(S.sheet.deck ? { checked: "" } : {}) });
      dk.onchange = () => { S.sheet.deck = dk.checked; buildPage(); };
      const over = nest.sheets.filter((s) => s.over), ok = nest.sheets.filter((s) => !s.over);
      const dims = (s) => s.over ? [Math.max(nest.SW, ...s.items.map((t) => t.w)), Math.max(nest.SH, ...s.items.map((t) => t.h))] : [nest.SW, nest.SH];
      const out = el("div", {},
        el("div", { class: "row hd-sheetbar" }, sz("len", "Sheet length"), sz("wid", "Sheet width"), el("label", { class: "hd-chk" }, dk, el("span", {}, "Include the deck")),
          dlBtn("Sheets: DXF", () => download(fileBase() + "-sheets.dxf", HC.dxfPatterns(nest), "application/dxf")),
          dlBtn("Sheets: SVG", () => nest.sheets.forEach((s, i) => { const [w, h] = dims(s); download(fileBase() + "-sheet" + (i + 1) + ".svg", HC.svgSheet(s, w, h), "image/svg+xml"); }))),
        el("p", { class: "mute" }, ok.length + " sheet" + (ok.length === 1 ? "" : "s") + " of " + S.sheet.len + " × " + S.sheet.wid + " in."
          + (nest.split ? " Pieces longer than a sheet are cut into parts that overlap by " + nest.scarf + " in for a scarf or butt-strap joint." : "")
          + (over.length ? " " + over.length + " piece" + (over.length === 1 ? " is" : "s are") + " too wide for the sheet (red): split " + (over.length === 1 ? "it" : "them") + " yourself." : "")
          + " Where a piece is cut twice (one for each side), turn one copy over so the good face is out on both sides."));
      const wrap = el("div", { class: "hd-sheets" });
      nest.sheets.forEach((s, i) => {
        const [w, h] = dims(s);
        const svg = svgEl("svg", { viewBox: "-1 -1 " + (w + 2) + " " + (h + 2), class: "hd-sheet" + (s.over ? " over" : ""), role: "img", "aria-label": "Sheet " + (i + 1) });
        svg.style.aspectRatio = (w + 2) + " / " + (h + 2);
        svgEl("rect", { x: 0, y: 0, width: w, height: h, class: "hd-board" }, svg);
        s.items.forEach((it) => HC.itemShapes(it).forEach((sh) => {
          svgEl("polygon", { points: sh.poly.map((p) => p[0].toFixed(2) + "," + (h - p[1]).toFixed(2)).join(" "), class: "hd-cut" }, svg);
          sh.marks.forEach((m) => svgEl("line", { x1: m.a[0].toFixed(2), y1: (h - m.a[1]).toFixed(2), x2: m.b[0].toFixed(2), y2: (h - m.b[1]).toFixed(2), class: "hd-mark" }, svg));
          let cx = 0, cy = 0; sh.poly.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= sh.poly.length; cy /= sh.poly.length;
          const tx = svgEl("text", { x: cx.toFixed(1), y: (h - cy).toFixed(1), class: "hd-tx", "text-anchor": "middle", "font-size": Math.max(1.5, Math.min(3, h / 14)) }, svg);
          tx.textContent = it.name + (it.parts > 1 ? " (part " + it.part + " of " + it.parts + ")" : "");
        }));
        wrap.append(el("figure", { class: "hd-fig wide" }, svg, el("figcaption", {}, el("b", {}, (s.over ? "Too big for a sheet" : "Sheet " + (i + 1)) + "  ·  " + s.items.length + " piece" + (s.items.length === 1 ? "" : "s")))));
      });
      out.append(wrap);
      return out;
    }
    function dataPage() {
      const h = S.h, t = el("table", { class: "hd-table" });
      t.append(el("thead", {}, el("tr", {}, el("th", {}, "Bulkhead"), el("th", {}, "Chine"), ...["X (out)", "Y (up)", "Z (aft)"].map((x) => el("th", {}, x)))));
      const body = el("tbody");
      for (let b = 0; b < 5; b++) for (let c = h.n - 1; c >= 0; c--) {
        const tr = el("tr", c === h.n - 1 ? { class: "first" } : {});
        tr.append(el("th", {}, c === h.n - 1 ? SIDE[b] : ""), el("th", {}, String(c + 1) + (c === 0 ? " keel" : c === h.n - 1 ? " sheer" : "")));
        [0, 1, 2].forEach((k) => {
          const inp = el("input", { type: "text", inputmode: "decimal", "aria-label": SIDE[b] + " chine " + (c + 1) + " " + "XYZ"[k] });
          inp.value = fd(h.main[b][c][k]);
          inp.onchange = () => {
            const v = pd(inp.value); if (!isFinite(v)) { inp.value = fd(S.h.main[b][c][k]); return; }
            const p = S.h.main[b][c].slice(); p[k] = v;
            HC.moveNode(S.h, b, c, p[0], p[1], k === 2 ? p[2] : undefined);
            commit(); syncPanel(); redraw(); buildPage();
          };
          inp.onkeydown = (e) => { if (e.key === "Enter") inp.blur(); };
          tr.append(el("td", {}, inp));
        });
        body.append(tr);
      }
      t.append(body);
      return el("div", { class: "hd-tablewrap" }, t);
    }

    /* ---------- files ---------- */
    const fileBase = () => (S.name || "hull").replace(/[^\w.\- ]+/g, "").trim().replace(/\s+/g, "-") || "hull";
    function download(name, text, type) {
      const url = URL.createObjectURL(new Blob([text], { type: type || "text/plain" }));
      const a = el("a", { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
    async function readFiles(files) {
      const got = [];
      for (const f of files) {
        try { const buf = await f.arrayBuffer(); const text = new TextDecoder("windows-1252").decode(buf); got.push({ name: f.name.replace(/\.[^.]+$/, ""), h: HC.parse(text) }); }
        catch (e) { err(f.name + ": " + e.message); }
      }
      if (!got.length) return;
      if (got.length === 1) { setHull(got[0].h, got[0].name); toast("Opened " + got[0].name); return; }
      S.opened = got; S.showLib = true; renderLib(); toast("Opened " + got.length + " designs: pick one below");
    }
    async function libLoad() {
      try { S.lib = await load("hulls"); if (!Array.isArray(S.lib)) S.lib = []; } catch { S.lib = null; }
      renderLib();
    }
    async function saveToHome() {
      const text = HC.serialize(S.h, { compact: true });
      try {
        let id = S.saveId;
        await mutate("hulls", (a) => {
          if (!Array.isArray(a)) a = [];
          const i = a.findIndex((x) => x.id === id);
          const rec = { id: id || uid(), name: S.name, info: S.h.info || "", at: new Date().toISOString(), text };
          if (i >= 0) a[i] = rec; else a.push(rec);
          id = rec.id; return a;
        });
        S.saveId = id; commit(); toast("Saved “" + S.name + "” in HomeDrop"); libLoad();
      } catch { /* mutate already showed the error */ }
    }
    function exportStep() {
      try {
        const m = HC.solidTriangles(S.h);
        if (m.F.length < 4) { err("This hull has no surface to export yet."); return; }
        download(fileBase() + ".stp", HC.stepFile(S.h, S.name), "application/step");
        toast(HC.isClosed(m) ? "Saved " + fileBase() + ".stp (closed solid, millimetres)" : "Saved " + fileBase() + ".stp. This hull has a pinched bow or stern, so it may open as a surface that needs repair in CAD");
      } catch (e) { err("Could not make the STEP file: " + e.message); }
    }
    function renderLib() {
      const box = q.lib; box.hidden = !S.showLib; if (!S.showLib) return;
      const row = (name, sub, actions) => el("li", {}, el("span", { class: "grow" }, el("b", {}, name), sub ? el("div", { class: "mute" }, sub) : ""), ...actions);
      const saved = S.lib == null ? [el("li", {}, el("span", { class: "mute" }, "Could not read the saved designs. Is the server running?"))] : S.lib.length ? S.lib.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).map((r) => row(r.name, (r.info ? r.info + "  ·  " : "") + new Date(r.at).toLocaleDateString(), [
        el("button", { type: "button", class: "p small", onclick: () => { try { setHull(HC.parse(r.text), r.name, r.id); S.showLib = false; renderLib(); } catch (e) { err(e.message); } } }, "Open"),
        el("button", { type: "button", class: "l", onclick: () => removeItem("hulls", r.id, r.name, libLoad) }, "Delete")])) : [el("li", {}, el("span", { class: "mute" }, "Nothing saved yet. Use Save to keep a design in HomeDrop."))];
      const opened = S.opened.map((o, i) => row(o.name, (o.h.info || "") + (o.h.info ? "  ·  " : "") + o.h.n + " chines", [el("button", { type: "button", class: "p small", onclick: () => { setHull(o.h, o.name); S.showLib = false; renderLib(); } }, "Open")]));
      box.replaceChildren(
        el("div", { class: "row", style: "justify-content:space-between" }, el("strong", {}, "Saved in HomeDrop"), el("button", { type: "button", class: "l", onclick: () => { S.showLib = false; renderLib(); } }, "Close")),
        el("ul", { class: "list" }, ...saved),
        ...(opened.length ? [el("strong", { style: "display:block;margin-top:14px" }, "From the files you picked"), el("ul", { class: "list hd-opened" }, ...opened)] : []));
    }

    /* ---------- build the page ---------- */
    function build() {
      q.thumb = {}; q.unitName = []; q.stations = []; q.bhChips = [];
      q.name = el("input", { type: "text", class: "hd-name", "aria-label": "Design name", maxlength: "60" });
      q.name.addEventListener("change", () => { S.name = q.name.value.trim() || "Untitled hull"; q.name.value = S.name; commit(); });
      q.undo = el("button", { type: "button", class: "l", onclick: () => restore(S.pos - 1) }, "Undo");
      q.redo = el("button", { type: "button", class: "l", onclick: () => restore(S.pos + 1) }, "Redo");
      const pick = el("input", { type: "file", multiple: "", accept: ".hul,.HUL,.txt", hidden: "" });
      pick.onchange = () => { readFiles([...pick.files]); pick.value = ""; };
      const bar = el("div", { class: "card hd-bar" },
        el("div", { class: "row" },
          el("button", { type: "button", class: "l", onclick: () => opts.back && opts.back() }, "◀ Apps"),
          el("strong", { class: "hd-title" }, "Hull Designer"), q.name,
          el("span", { class: "grow" }), q.undo, q.redo),
        el("div", { class: "row hd-actions" },
          el("button", { type: "button", class: "p small", onclick: () => { setHull(HC.starter(), "Skiff"); toast("New starter hull"); } }, "New"),
          el("button", { type: "button", class: "p small", onclick: () => pick.click() }, "Open .hul file"),
          el("button", { type: "button", class: "p small", onclick: () => { S.showLib = !S.showLib; if (S.showLib) libLoad(); else renderLib(); } }, "Saved designs"),
          el("button", { type: "button", class: "p small", onclick: saveToHome }, "Save to HomeDrop"),
          el("button", { type: "button", class: "p small", onclick: () => download(fileBase() + ".hul", HC.serialize(S.h), "text/plain") }, "Download .hul"),
          el("button", { type: "button", class: "p small", onclick: exportStep }, "Export STEP"), pick));
      q.lib = el("div", { class: "card hd-lib", hidden: "" });

      // view buttons (with live thumbnails for the four main views)
      const tabs = el("div", { class: "hd-tabs", role: "tablist" });
      VIEWS.forEach(([v, label]) => {
        const cv = el("canvas", { "aria-hidden": "true" }); q.thumb[v] = cv;
        tabs.append(el("button", { type: "button", role: "tab", class: "hd-tab", "data-v": v, onclick: () => setView(v) }, cv, el("span", {}, label)));
      });
      PAGES.forEach(([v, label]) => tabs.append(el("button", { type: "button", role: "tab", class: "hd-tab page", "data-v": v, onclick: () => setView(v) }, el("span", {}, label))));

      q.main = el("canvas", { class: "hd-main", role: "img", "aria-label": "Hull drawing" });
      wire(q.main);
      q.page = el("div", { class: "hd-page", hidden: "" });
      q.hint = el("p", { class: "mute hd-hint" });
      q.selTitle = el("b", {});
      ["x", "y", "z"].forEach((k, i) => { q["s" + k] = numField("sel-" + k, "Selected point " + k.toUpperCase(), (inp) => selSet(i, inp)); });
      q.sel = el("div", { class: "card hd-sel", hidden: "" }, q.selTitle, el("div", { class: "row" },
        field("X out", q.sx, "in"), field("Y up", q.sy, "in"), field("Z aft", q.sz, "in")));
      q.bhRow = el("div", { class: "chips hd-bhs", role: "group", "aria-label": "Bulkhead" }, el("span", { class: "mute" }, "Bulkhead (Section view): "));
      SIDE.forEach((n, i) => { const b = el("button", { type: "button", class: "chip", "aria-pressed": "false", onclick: () => { S.bh = i; if (S.sel) S.sel = { bh: i, c: Math.min(S.sel.c, S.h.n - 1) }; syncBhChips(); redraw(); } }, n); q.bhChips.push(b); q.bhRow.append(b); });
      q.size = el("div", { class: "hd-size" });
      q.fold = el("button", { type: "button", class: "hd-fold", "aria-expanded": "true", onclick: () => { S.fold = !S.fold; syncFold(); } }, "Controls ▸");
      q.view = el("div", { class: "hd-view" }, q.main, q.page, q.fold);
      const stage = el("div", { class: "hd-stage" }, tabs, q.bhRow, q.view, q.hint, q.sel);

      // side
      q.chines = el("select", { "aria-label": "Number of chines", onchange: () => { HC.setChines(S.h, +q.chines.value); S.sel = null; commit(); syncPanel(); redraw(); } });
      for (let n = HC.MINN; n <= HC.MAXN; n++) q.chines.append(el("option", { value: String(n) }, n + (n === 2 ? " (a V or flat bottom)" : " chines")));
      q.units = el("select", { "aria-label": "Units to show", onchange: () => { S.units = q.units.value; syncPanel(); redraw(); } },
        el("option", { value: "dec" }, "inches (decimal)"), el("option", { value: "eighths" }, "inches and eighths"), el("option", { value: "mm" }, "millimetres"));
      for (let i = 0; i < 5; i++) {
        const inp = numField("st" + i, SIDE[i] + " station", (e) => {
          const v = pd(e.value); if (isFinite(v)) { HC.setStation(S.h, i, v); commit(); } syncPanel(); redraw(); });
        q.stations.push(inp);
      }
      q.lock = el("input", { type: "checkbox", id: "hd-lock", onchange: () => { S.h.lock = q.lock.checked; commit(); } });
      q.loa = numField("loa", "Length overall", () => { });
      q.autospline = el("input", { type: "checkbox", id: "hd-auto", onchange: () => { S.h.auto = q.autospline.checked; HC.fair(S.h); commit(); redraw(); } });
      const stationFields = el("div", { class: "hd-stations" }, ...SIDE.map((n, i) => field(n, q.stations[i], "in")));
      const hullCard = el("div", { class: "card" }, el("strong", {}, "Hull"), q.size,
        el("div", { class: "stack" },
          el("label", {}, "Chines", q.chines),
          el("label", {}, "Show numbers as", q.units),
          el("div", { class: "hd-sub" }, "Bulkhead stations (distance from the stem)"), stationFields,
          el("label", { class: "hd-chk" }, q.lock, el("span", {}, "Lock stations (stop fore/aft moves)")),
          el("label", { class: "hd-chk" }, q.autospline, el("span", {}, "Fair the in-between sections automatically")),
          el("div", { class: "row" }, field("Length overall", q.loa, "in"), el("button", { type: "button", class: "p small", onclick: () => {
            const v = pd(q.loa.value); if (!(v > 0)) { err("Type the length you want, then press Rescale."); return; }
            HC.rescaleLOA(S.h, v); commit(); syncPanel(); redraw(); toast("Boat rescaled to " + fd(v) + " " + unitName()); } }, "Rescale"))));

      q.wmode = el("select", { "aria-label": "How to set the water", onchange: () => { S.water.mode = q.wmode.value; syncPanel(); redraw(); } },
        el("option", { value: "load" }, "From the total weight (it floats)"), el("option", { value: "wl" }, "From a waterline height"));
      q.wload = numField("wload", "Total weight", (i) => { const v = parseFloat(i.value); if (v >= 0) { S.water.load = S.units === "mm" ? v / 0.45359 : v; } syncPanel(); redraw(); });
      q.wwl = numField("wwl", "Waterline height", (i) => { const v = pd(i.value); if (isFinite(v)) S.water.wl = v; syncPanel(); redraw(); });
      const slider = (k, min, max, label) => { const inp = numField("w" + k, label, (i) => { const v = parseFloat(i.value); if (isFinite(v)) S.water[k] = HC.clamp(v, min, max); syncPanel(); redraw(); }); q["w" + k] = inp; return inp; };
      const rangeFor = (k, min, max, label) => { const r = el("input", { type: "range", min: String(min), max: String(max), step: "1", "aria-label": label }); r.value = String(S.water[k]); r.oninput = () => { S.water[k] = +r.value; q["w" + k].value = r.value; redraw(); }; q["r" + k] = r; return r; };
      q.loadUnit = el("span", { class: "hd-u" }); q.unitName.push(q.loadUnit);
      q.loadRow = el("label", { class: "hd-f" }, el("span", { class: "hd-fl" }, "Total weight (hull + gear + people)"), el("span", { class: "hd-fi" }, q.wload, q.loadUnit));
      q.wlRow = el("label", { class: "hd-f" }, el("span", { class: "hd-fl" }, "Waterline height above the keel"), el("span", { class: "hd-fi" }, q.wwl, el("span", { class: "hd-u" }, "")));
      q.wlRow.querySelector(".hd-u").dataset.u = "1"; q.unitName.push(q.wlRow.querySelector(".hd-u"));
      q.salt = el("input", { type: "checkbox", id: "hd-salt", onchange: () => { S.water.salt = q.salt.checked; redraw(); } });
      q.wshow = el("input", { type: "checkbox", id: "hd-wshow", onchange: () => { S.water.show = q.wshow.checked; redraw(); } });
      q.hydro = el("div", { class: "hd-hydro" });
      const heelInp = slider("heel", -60, 60, "Heel angle"), pitchInp = slider("pitch", -15, 15, "Pitch angle");
      const waterCard = el("div", { class: "card" }, el("strong", {}, "Water and stability"),
        el("div", { class: "stack" },
          el("label", {}, "Set the water", q.wmode), q.loadRow, q.wlRow,
          el("label", { class: "hd-f" }, el("span", { class: "hd-fl" }, "Heel (degrees, starboard down)"), el("span", { class: "hd-fi" }, heelInp, rangeFor("heel", -60, 60, "Heel slider"))),
          el("label", { class: "hd-f" }, el("span", { class: "hd-fl" }, "Pitch (degrees, bow up)"), el("span", { class: "hd-fi" }, pitchInp, rangeFor("pitch", -15, 15, "Pitch slider"))),
          el("label", { class: "hd-chk" }, q.salt, el("span", {}, "Salt water")),
          el("label", { class: "hd-chk" }, q.wshow, el("span", {}, "Show the waterline")),
          q.hydro),
        el("p", { class: "mute" }, "Assumes the hull weight is spread evenly through its volume. Fore-and-aft trim is only what you enter as pitch. An estimate for design work, not a stability certificate."));
      q.info = el("input", { type: "text", maxlength: "80", "aria-label": "Description" }); q.designer = el("input", { type: "text", maxlength: "60", "aria-label": "Designer" });
      q.email = el("input", { type: "text", maxlength: "80", "aria-label": "Email" }); q.date = el("input", { type: "text", maxlength: "20", "aria-label": "Date" });
      [["info", "info"], ["designer", "designer"], ["email", "email"], ["date", "date"]].forEach(([k, f]) => q[k].addEventListener("change", () => { S.h[f] = q[k].value; commit(); }));
      const infoCard = el("div", { class: "card" }, el("strong", {}, "About this design"), el("div", { class: "stack" },
        el("label", {}, "Description", q.info), el("label", {}, "Designer", q.designer), el("label", {}, "Email", q.email), el("label", {}, "Date", q.date)));
      q.sideEl = el("div", { class: "hd-side" }, hullCard, waterCard, infoCard);
      const side = q.sideEl;

      // 3D controls sit under the main canvas
      q.cam3 = el("div", { class: "row hd-cam", hidden: "" },
        el("button", { type: "button", class: "l", onclick: () => { Object.assign(S.cam, { yaw: 58, pitch: 22, z: 1 }); redraw(); } }, "Reset"),
        el("button", { type: "button", class: "l", onclick: () => { Object.assign(S.cam, { yaw: 90, pitch: 0 }); redraw(); } }, "Side"),
        el("button", { type: "button", class: "l", onclick: () => { Object.assign(S.cam, { yaw: 0, pitch: 0 }); redraw(); } }, "Bow"),
        el("button", { type: "button", class: "l", onclick: () => { Object.assign(S.cam, { yaw: 90, pitch: 89 }); redraw(); } }, "Top"),
        el("button", { type: "button", class: "l", onclick: () => { S.spin = !S.spin; if (S.spin) spin(); } }, "Spin"),
        q.shadeBox = el("input", { type: "checkbox", checked: "", onchange: (e) => { S.shaded = e.target.checked; if (!S.shaded && S.light.on) { S.light.on = false; q.lightBox.checked = false; syncLight(); } redraw(); } }),
        el("label", { class: "hd-chk" }, q.shadeBox, el("span", {}, "Shaded panels")),
        el("label", { class: "hd-chk" }, q.lightBox = el("input", { type: "checkbox", id: "hd-light", onchange: (e) => { S.light.on = e.target.checked; if (S.light.on) { S.shaded = true; q.shadeBox.checked = true; } syncLight(); redraw(); } }), el("span", {}, "Lighting")));
      q.lightRow = el("div", { class: "card hd-lightbar", hidden: "" }, el("strong", {}, "Lighting"), el("div", { class: "hd-lights" },
        lightSlider("az", -180, 180, "Direction", "°"), lightSlider("el", 5, 90, "Height", "°"), lightSlider("bright", 0, 150, "Brightness", "%"),
        lightSlider("amb", 0, 100, "Ambient", "%"), lightSlider("shine", 0, 100, "Shine", "%"),
        el("label", { class: "hd-chk" }, q.warmBox = el("input", { type: "checkbox", checked: "", onchange: (e) => { S.light.warm = e.target.checked; redraw(); } }), el("span", {}, "Warm light")),
        el("button", { type: "button", class: "l", onclick: () => { Object.assign(S.light, { az: -40, el: 45, bright: 90, amb: 30, shine: 35, warm: true }); q.warmBox.checked = true; syncLight(); redraw(); } }, "Reset light")));
      q.view.append(q.cam3, q.lightRow);                          // over the drawing on wide screens, below it on narrow ones

      q.grid = el("div", { class: "hd-grid" }, stage);
      root.replaceChildren(el("div", { class: "hd-app" }, bar, q.lib, q.grid));
      root.classList.add("hd-root");
    }
    function lightSlider(k, min, max, label, unit) {
      const out = el("b", {}), r = el("input", { type: "range", min: String(min), max: String(max), step: "1", "aria-label": label });
      r.dataset.k = k; r.value = String(S.light[k]);
      const show = () => { out.textContent = S.light[k] + unit; };
      r.oninput = () => { S.light[k] = +r.value; show(); redraw(); }; show();
      (q.lightSliders = q.lightSliders || []).push([r, k, show]);
      return el("label", { class: "hd-ls" }, el("span", {}, label), r, out);
    }
    function syncLight() {
      q.lightRow.hidden = !(S.light.on && S.view === "3d");
      (q.lightSliders || []).forEach(([r, k, show]) => { r.value = String(S.light[k]); show(); });
    }
    function syncFold() {
      q.view.classList.toggle("folded", S.fold);
      q.fold.textContent = S.fold ? "◂ Controls" : "Controls ▸";
      q.fold.setAttribute("aria-expanded", String(!S.fold));
      redraw();
    }
    /* the stage has an "about" page too */
    function aboutPage() {
      const a = (href, t) => el("a", { href, target: "_blank", rel: "noopener noreferrer" }, t);
      const li = (...k) => el("li", {}, ...k);
      return el("div", { class: "hd-about" },
        el("h2", {}, "Gregg Carlson and Hulls"),
        el("p", {}, "The original ", el("b", {}, "Hull Designer"), " (the file you see as ", el("code", {}, "hulls32.exe"), ") is a free Windows program written by Gregg Carlson of ", a("https://carlsondesign.com/", "Carlson Design"), " in Tulsa, Oklahoma. It is a simple, interactive, visual 3-D hull design program for modelling and developing panels for hard-chine boats: you pull a hull's chines about in three views, and it unrolls the plywood panels for you."),
        el("h3", {}, "Carlson Design"),
        el("ul", {},
          li("A family-owned company in Tulsa since 1987, now over 35 years in business."),
          li("In 1987 it introduced what it calls the affordable, high-performance, large-bed plotter/cutter. Its plotter-cutters, digitizers, vacuum tables and pattern software are designed and built in its Tulsa factory."),
          li("Its machines have gone to customers in more than 50 countries, for sails, boat covers and, as the company puts it, \u201Ceven boat hulls\u201D."),
          li("Hulls grew out of that business: the plotter files it writes (the ", el("code", {}, "carlson*.uc"), " files) are for Carlson's own plotters, with DXF and HPGL for everyone else.")),
        el("h3", {}, "What the program has been"),
        el("ul", {},
          li("Bulkheads, a stem and transom, and up to 10 chines (the 2002 manual says 2 to 6), with two more faired points between each pair of bulkheads."),
          li("Centre of buoyancy, waterline length and righting moment, heeled or pitched; patterns for the stem, transom, bulkheads, up to 8 frames and every strake; nesting on 3, 4 or 5 sheets; hand-plotting lists; and output as VRML, DXF, HPGL or Carlson plotter files."),
          li("A tradition of sharing: the 2002 notes invite designers to send in their ", el("code", {}, ".hul"), " files for the free distribution, and a single download carries hundreds of designs from builders around the world."),
          li("An open file format: in September 2013 Gregg wrote up the plain-text ", el("code", {}, ".hul"), " layout so that other people could write files for it, which is what lets this web version open the originals."),
          li("Spin-offs by other people: a tutorial by Gavin Atkin, spreadsheet tools such as Ed Bachmann's \u201CHulls Fiddle\u201D, and a Carvel2Clinker converter that ships alongside it.")),
        el("p", { class: "mute" }, "The manual he wrote in August 2002 describes it as \u201Ca free program written and provided for fun\u201D, and says he is happy to correspond about projects, bugs and suggestions."),
        el("h3", {}, "About the person"),
        el("p", {}, "Carlson Design's website and the program's own notes say very little about Gregg himself. They name him as the program's author, and the program's files show it kept being updated from the early 2000s to at least 2013 (the notes and the 32-bit program are dated September and December 2013). Beyond that there is no published biography, so none is guessed at here. If you know more, Carlson Design can be reached through its website."),
        el("h3", {}, "Links"),
        el("ul", {},
          li(a("https://carlsondesign.com/hull-designer/", "Hull Designer page"), " on the Carlson Design site, with the free download and the manual."),
          li(a("https://carlsondesign.com/about-us/", "About Carlson Design"), ".")),
        el("div", { class: "hd-note" }, el("b", {}, "About this web version. "), "It is a separate, new implementation by HomeDrop, written from the published file format and manual. It is not made by or affiliated with Carlson Design, and no code from the original was used. Credit for the idea, the file format and thirty years of shared hull designs belongs to the original author."));
    }
    function spin() {
      if (!S.spin || !root.isConnected || S.view !== "3d") { S.spin = false; return; }
      S.cam.yaw += 0.8; paint(); requestAnimationFrame(spin);
    }
    function selSet(i, inp) {
      if (!S.sel) return;
      const v = pd(inp.value), n = S.h.main[S.sel.bh][S.sel.c];
      if (!isFinite(v)) { inp.value = fd(n[i]); return; }
      const p = n.slice(); p[i] = v;
      HC.moveNode(S.h, S.sel.bh, S.sel.c, p[0], p[1], i === 2 ? p[2] : undefined);
      commit(); syncPanel(); redraw();
    }
    function setView(v) {
      S.view = v; S.spin = false;
      const page = PAGES.some(([p]) => p === v);
      q.main.hidden = page; q.page.hidden = !page; q.cam3.hidden = v !== "3d";
      (page ? q.grid : q.view).append(q.sideEl);                   // controls hover over the drawing; beside the page on the table pages
      q.fold.hidden = page; q.view.classList.toggle("float", !page); syncLight(); syncFold();
      q.bhRow.hidden = v !== "section";
      q.hint.textContent = HINT[v];
      root.querySelectorAll(".hd-tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === v)));
      if (page) { q.sel.hidden = true; buildPage(); } else redraw();
      try { localStorage.setItem("hd.hull.view", v); } catch { /* private mode */ }
    }

    /* ---------- start ---------- */
    build();
    let start = null;
    try {
      const d = JSON.parse(localStorage.getItem("hd.hull.draft") || "null");
      if (d && d.text) start = { h: HC.parse(d.text), name: d.name, id: d.id };
    } catch { /* no draft */ }
    if (start) setHull(start.h, start.name, start.id); else setHull(S.h, S.name);
    let v0 = "section"; try { v0 = localStorage.getItem("hd.hull.view") || "section"; } catch { /* ignore */ }
    setView(VIEWS.concat(PAGES).some(([v]) => v === v0) ? v0 : "section");
    const ro = new ResizeObserver(() => redraw()); ro.observe(q.main);
    q.thumbs = Object.values(q.thumb); q.thumbs.forEach((t) => ro.observe(t));
    const onKeyGlobal = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && root.contains(document.activeElement) && document.activeElement.tagName !== "INPUT") { e.preventDefault(); restore(S.pos + (e.shiftKey ? 1 : -1)); } };
    document.addEventListener("keydown", onKeyGlobal);
    return { destroy() { ro.disconnect(); document.removeEventListener("keydown", onKeyGlobal); S.spin = false; }, state: S };
  }
  window.HullDesigner = { mount };
})();

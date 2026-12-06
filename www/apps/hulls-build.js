"use strict";
/* Hull Designer: how the boat is built. Skin thickness, bulkhead thickness, seam methods (stitch-and-glue holes,
   tab-and-slot, finger joints, backing strips), and the flat parts they produce for a laser cutter or CNC.
   Loaded after hulls-core.js; adds HullCore.build. Lengths are inches (like the rest of the designer). */
(function (root) {
  const HC = root.HullCore || (typeof require !== "undefined" ? require("./hulls-core.js") : null);
  const MM = 1 / 25.4;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  /* skin and bulkhead materials: kilograms per cubic metre */
  const MATERIALS = [
    { id: "ply", name: "Plywood", kgm3: 650 }, { id: "balsa", name: "Balsa", kgm3: 150 }, { id: "foam", name: "PVC foam board", kgm3: 250 },
    { id: "mdf", name: "MDF / hardboard", kgm3: 750 }, { id: "abs", name: "ABS / styrene sheet", kgm3: 1050 }, { id: "glass", name: "Glass cloth and epoxy", kgm3: 1800 },
    { id: "print", name: "3D print (PLA)", kgm3: 1250 },
  ];
  const SEAM_METHODS = {
    chine: [["stitch", "Stitch and glue"], ["finger", "Finger joint"], ["butt", "Butt + backing strip"], ["glue", "Glue only"]],
    keel: [["stitch", "Stitch and glue"], ["finger", "Finger (needs keel panel)"], ["butt", "Butt + backing strip"], ["glue", "Glue only"]],
    ends: [["stitch", "Stitch and glue"], ["glue", "Glue only"]],
    frames: [["tab", "Tabs through slots"], ["glue", "Glue only (fillet)"]],
  };

  /* sensible starting values: full size (1/4 in ply, 1/8 in holes every 4 in) or model (1.5 mm ply, 1 mm holes every 15 mm) */
  function defaults(scale) {
    return scale ? {
      mat: "ply", t: 1.5 * MM, bt: 3 * MM, bsame: false, bpos: "centre", touched: false,
      seam: { keel: "stitch", chine: "stitch", ends: "stitch", frames: "tab" }, over: {},
      stitch: { dia: 1.0 * MM, pitch: 15 * MM, setback: 4 * MM, margin: 6 * MM, pattern: "single", gap: 3 * MM, path: "follow", tight: true },
      tab: { width: 8 * MM, pitch: 22 * MM, clear: 0.1 * MM }, finger: { pitch: 6 * MM }, strip: { width: 8 * MM },
      bulk: { mode: "design", list: [], type: "solid", ribw: 8 * MM, next: 1 }, runners: [], runnerSize: { w: 3 * MM, d: 3 * MM },
    } : {
      mat: "ply", t: 6 * MM, bt: 12 * MM, bsame: false, bpos: "centre", touched: false,
      seam: { keel: "stitch", chine: "stitch", ends: "stitch", frames: "glue" }, over: {},
      stitch: { dia: 3 * MM, pitch: 100 * MM, setback: 12 * MM, margin: 25 * MM, pattern: "single", gap: 12 * MM, path: "follow", tight: true },
      tab: { width: 25 * MM, pitch: 75 * MM, clear: 0.5 * MM }, finger: { pitch: 25 * MM }, strip: { width: 25 * MM },
      bulk: { mode: "design", list: [], type: "solid", ribw: 60 * MM, next: 1 }, runners: [], runnerSize: { w: 19 * MM, d: 19 * MM },
    };
  }
  const matOf = (B) => MATERIALS.find((m) => m.id === B.mat) || MATERIALS[0];
  /* weight of the empty skin in pounds (panel area x thickness x density, +35% for frames, glue and finish) */
  function skinWeightLb(h, B) {
    const kgm2 = matOf(B).kgm3 * (B.t * 0.0254);
    return HC.estimateHullWeight(h, { arealKgM2: kgm2 });
  }
  /* which method a seam really uses */
  function methodOf(h, B, key, hasKeelPanel) {
    let m = B.over[key];
    if (!m) m = key === "keel" ? B.seam.keel : key === "stem" || key === "transom" ? B.seam.ends : B.seam.chine;
    if (m === "finger" && key === "keel" && !hasKeelPanel) m = "stitch";       // two identical halves cannot interlock along the keel line
    return m;
  }

  /* ---------- the inside of the skin ---------- */
  /* The hull lines are the outside of the skin. This returns the same 13 x n grid of points moved inward by the skin thickness t
     (corners are mitred so both panels keep a thickness of t). */
  function innerSurface(h, t) {
    const n = h.n, V = h.virt, out = V.map((s) => s.map((p) => p.slice()));
    if (!(t > 0)) return out;
    const wide = Math.max(...V.map((s) => s[0][0])) > 0.125;
    const quadN = (i, k) => {                                              // outward normal of the strake quad between stations i, i+1 and chines k, k+1 (right side)
      const A = V[i][k], B = V[i][k + 1], A2 = V[i + 1][k], B2 = V[i + 1][k + 1];
      const n1 = cross(sub3(B, A), sub3(A2, A)), n2 = cross(sub3(B2, B), sub3(A2, B));
      return unit3([n1[0] + n2[0], n1[1] + n2[1], n1[2] + n2[2]]);
    };
    const panelN = (i, k) => {                                             // at a station, averaged over the quads either side
      const l = [];
      if (i > 0) l.push(quadN(i - 1, k)); if (i < 12) l.push(quadN(i, k));
      return unit3(l.reduce((a, v) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0]));
    };
    const mir = (v) => [-v[0], v[1], v[2]];
    for (let i = 0; i < 13; i++) for (let c = 0; c < n; c++) {
      const ns = [];
      if (c > 0) ns.push(panelN(i, c - 1));
      if (c < n - 1) ns.push(panelN(i, c));
      if (c === 0) ns.push(wide ? [0, -1, 0] : mir(panelN(i, 0)));
      let m;
      if (ns.length === 1) m = ns[0];
      else {
        const a = ns[0], b = ns[1], s = [a[0] + b[0], a[1] + b[1], a[2] + b[2]], d = 1 + dot3(a, b);
        m = d < 0.35 ? unit3(s).map((v) => v * 2.5) : s.map((v) => v / d);   // a sharp corner is capped
      }
      out[i][c] = [V[i][c][0] - m[0] * t, V[i][c][1] - m[1] * t, V[i][c][2] - m[2] * t];
      if (out[i][c][0] < 0 && !wide && c === 0) out[i][c][0] = 0;
    }
    return out;
  }

  /* ---------- little 2-D helpers ---------- */
  const polyLen = (p) => { let t = 0; for (let i = 1; i < p.length; i++) t += dist2(p[i], p[i - 1]); return t; };
  /* point at arc length u along a polyline, with the unit tangent there */
  function pointAt(poly, u) {
    let acc = 0;
    for (let i = 1; i < poly.length; i++) {
      const L = dist2(poly[i], poly[i - 1]);
      if (acc + L >= u - 1e-9 || i === poly.length - 1) {
        const t = L > 0 ? clamp((u - acc) / L, 0, 1) : 0, a = poly[i - 1], b = poly[i];
        const tx = L > 0 ? (b[0] - a[0]) / L : 1, ty = L > 0 ? (b[1] - a[1]) / L : 0;
        return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], t: [tx, ty] };
      }
      acc += L;
    }
    return { p: poly[0], t: [1, 0] };
  }
  /* smoothed tangent: average of the segments either side of u, so holes do not jump at a station kink */
  function frameAt(poly, u) {
    const e = 0.5 * Math.min(1, polyLen(poly) / 20), a = pointAt(poly, Math.max(0, u - e)), b = pointAt(poly, Math.min(polyLen(poly), u + e));
    const tx = b.p[0] - a.p[0], ty = b.p[1] - a.p[1], l = Math.hypot(tx, ty) || 1;
    return { p: pointAt(poly, u).p, t: [tx / l, ty / l] };
  }
  const centroid = (p) => { let x = 0, y = 0; p.forEach((q) => { x += q[0]; y += q[1]; }); return [x / p.length, y / p.length]; };
  /* where along the edge holes or tabs go: u values from the start of the edge */
  function positions(L, o) {
    const m = Math.min(o.margin, L / 3), span = L - 2 * m;
    if (!(span > 1e-6)) return L > 1e-6 ? [L / 2] : [];
    const u = [m];
    if (!o.tight) { const k = Math.max(1, Math.round(span / o.pitch)); for (let j = 1; j <= k; j++) u.push(m + span * j / k); }
    else {                                                                 // closer together near the ends, where the panels curve most
      let x = m;
      for (let g = 0; g < 400; g++) {
        const d = Math.min(x - m, L - m - x), f = 0.5 + 0.5 * Math.min(1, d / (3 * o.pitch));
        x += o.pitch * f;
        if (x >= L - m - 0.35 * o.pitch * f) break;
        u.push(x);
      }
      u.push(L - m);
    }
    return u;
  }
  /* stitch holes along one edge. `inwardRef` is a point on the panel's side of the edge. Returns [[x, y, dia], ...] */
  function stitchHoles(edge, inwardRef, S) {
    const L = polyLen(edge); if (L < 2 * S.margin * 0.5 + S.dia * 2) return [];
    const mid = pointAt(edge, L / 2), nrm = [-mid.t[1], mid.t[0]];
    const sign = ((inwardRef[0] - mid.p[0]) * nrm[0] + (inwardRef[1] - mid.p[1]) * nrm[1]) >= 0 ? 1 : -1;
    const us = positions(L, S), rows = [];
    const row = (off, pick, shift) => {
      const r = us.map((u, j) => {
        if (pick && !pick(j)) return null;
        const f = frameAt(edge, clamp(u + (shift || 0), 0, L)), n = [-f.t[1] * sign, f.t[0] * sign];
        return [f.p[0] + n[0] * off, f.p[1] + n[1] * off];
      }).filter(Boolean);
      return r;
    };
    if (S.pattern === "double") { rows.push(row(S.setback, null)); rows.push(row(S.setback + S.gap, null)); }
    else if (S.pattern === "staggered") { rows.push(row(S.setback, (j) => j % 2 === 0)); rows.push(row(S.setback + S.gap, (j) => j % 2 === 1)); }
    else if (S.pattern === "paired") { rows.push(row(S.setback, null, -S.gap / 2)); rows.push(row(S.setback, null, S.gap / 2)); }
    else rows.push(row(S.setback, null));
    if (S.path === "smooth") rows.forEach((r) => { for (let pass = 0; pass < 2; pass++) for (let i = 1; i < r.length - 1; i++) r[i] = [(r[i - 1][0] + 2 * r[i][0] + r[i + 1][0]) / 4, (r[i - 1][1] + 2 * r[i][1] + r[i + 1][1]) / 4]; });
    return rows.flat().map((p) => [p[0], p[1], S.dia]);
  }
  /* an edge with rectangular fingers: alternate cells sit on the line or are cut back by `depth`. phase 0 and phase 1 mate. */
  function fingerEdge(edge, inwardRef, depth, pitch, phase) {
    const L = polyLen(edge), cells = Math.max(2, Math.round(L / pitch)), cw = L / cells;
    const mid = pointAt(edge, L / 2), nrm = [-mid.t[1], mid.t[0]];
    const sign = ((inwardRef[0] - mid.p[0]) * nrm[0] + (inwardRef[1] - mid.p[1]) * nrm[1]) >= 0 ? 1 : -1;
    const out = [];
    for (let j = 0; j < cells; j++) {
      const off = ((j + phase) % 2 === 0) ? 0 : depth;
      for (const u of [j * cw, (j + 1) * cw]) {
        const f = frameAt(edge, clamp(u, 0, L)), n = [-f.t[1] * sign, f.t[0] * sign];
        out.push([f.p[0] + n[0] * off, f.p[1] + n[1] * off]);
      }
    }
    return out;
  }
  const rectPoly = (c, d, n, len, wid) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [c[0] + d[0] * a * len / 2 + n[0] * b * wid / 2, c[1] + d[1] * a * len / 2 + n[1] * b * wid / 2]);
  /* where the chine curve c (13 points of the hull) crosses station z, as a position on the flat edge `flat` (13 matching points) */
  function edgeAtZ(chine3, flat, z) {
    for (let i = 0; i < 12; i++) {
      const z0 = chine3[i][2], z1 = chine3[i + 1][2], lo = Math.min(z0, z1), hi = Math.max(z0, z1);
      if (z < lo - 1e-9 || z > hi + 1e-9) continue;
      const t = hi - lo < 1e-9 ? 0 : (z - z0) / (z1 - z0);
      return [flat[i][0] + (flat[i + 1][0] - flat[i][0]) * t, flat[i][1] + (flat[i + 1][1] - flat[i][1]) * t];
    }
    return null;
  }
  const normPoly = (poly) => { let mx = 1e9, my = 1e9; poly.forEach((p) => { mx = Math.min(mx, p[0]); my = Math.min(my, p[1]); }); return [mx, my]; };
  const sizeOf = (poly) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; poly.forEach((p) => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); return [x1 - x0, y1 - y0]; };
  const shiftPiece = (p, dx, dy) => {
    p.poly = p.poly.map((q) => [q[0] + dx, q[1] + dy]);
    if (p.A) { p.A = p.A.map((q) => [q[0] + dx, q[1] + dy]); p.B = p.B.map((q) => [q[0] + dx, q[1] + dy]); }
    p.holes = (p.holes || []).map((q) => [q[0] + dx, q[1] + dy, q[2]]);
    p.slots = (p.slots || []).map((s) => s.map((q) => [q[0] + dx, q[1] + dy]));
    p.cuts = (p.cuts || []).map((s) => s.map((q) => [q[0] + dx, q[1] + dy]));
    if (p.ox !== undefined) { p.ox -= dx; p.oy -= dy; }
    p.marks = (p.marks || []).map((m) => ({ a: [m.a[0] + dx, m.a[1] + dy], b: [m.b[0] + dx, m.b[1] + dy], label: m.label }));
    if (p.centre !== undefined) p.centre += dx;
  };

  /* the frames (bulkheads) and where their faces sit: [{ name, z (station), zc (the plane the plate is cut at) }] */
  const FRAME_TYPES = [["solid", "Solid plate"], ["closed", "Closed ring (O)"], ["open", "Open ring (U)"]];
  function frameList(h, B) {
    const off = B.bpos === "fwd" ? B.bt / 2 : B.bpos === "aft" ? -B.bt / 2 : 0, bd = HC.bounds(h), out = [], bk = B.bulk || { mode: "design", list: [], type: "solid" };
    if (bk.mode === "custom") {
      bk.list.filter((x) => x.z > bd.minZ + 0.01 && x.z < bd.maxZ - 0.01).slice().sort((a, b) => a.z - b.z).forEach((x, i) => out.push({ name: "Bulkhead " + (i + 1) + " @ " + (Math.round(x.z * 100) / 100), z: x.z, id: x.id, type: x.type || bk.type }));
    } else {
      for (let b = 1; b <= 3; b++) out.push({ name: "Bulkhead " + (b + 1), z: HC.meanZ(h, b), type: bk.type });
      h.frames.forEach((z, i) => { if (z > bd.minZ + 0.01 && z < bd.maxZ - 0.01) out.push({ name: "Frame " + (i + 1) + " @ " + (Math.round(z * 100) / 100), z, type: bk.type }); });
    }
    out.forEach((f) => { f.zc = f.z + off; });
    return out;
  }
  /* the section of the skin's inside at z, as chines that exist there: [{ c, x, y }] on the right side */
  function ringAt(hi, z) {
    const r = [];
    for (let c = 0; c < hi.n; c++) { const p = HC.chinePoint(hi, c, z); if (p) r.push({ c, x: p[0], y: p[1] }); }
    return r;
  }

  /* ---------- all the flat parts, with their joinery ---------- */
  function patterns(h, B) {
    const base = HC.patterns(h), n = h.n, t = Math.max(0, B.t), S = B.stitch;
    const inner = innerSurface(h, t), hi = Object.assign({}, h, { virt: inner });
    const bd = HC.bounds(h), hasKeel = base.some((p) => p.kind === "keel");
    const frames = frameList(h, B), tabOn = B.seam.frames === "tab" && t > 0;
    const strakes = base.filter((p) => p.kind === "strake"), keelP = base.find((p) => p.kind === "keel");
    const col = (c) => h.virt.map((s) => s[c]);
    const stitchOn = (key) => methodOf(h, B, key, hasKeel) === "stitch";
    const fingerOn = (key) => t > 0 && methodOf(h, B, key, hasKeel) === "finger";

    /* tab geometry shared by the plate and the skin: fractions along each edge */
    const tabFracs = (len) => { const k = Math.max(1, Math.round(len / B.tab.pitch)), w = Math.min(B.tab.width, 0.6 * len / k); return { fr: Array.from({ length: k }, (_, j) => (j + 0.5) / k), w }; };
    const slotsFor = (piece, ia, ib, key) => {                             // slots along each frame line on this panel
      if (!tabOn) return;
      frames.forEach((f) => {
        const a = edgeAtZ(col(ia), piece.A, f.zc), b = edgeAtZ(col(ib), piece.B, f.zc);
        if (!a || !b) return;
        const L = dist2(a, b); if (L < B.tab.width * 0.8) return;
        const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], nn = [-d[1], d[0]], tf = tabFracs(L);
        tf.fr.forEach((fr) => piece.slots.push(rectPoly([a[0] + d[0] * L * fr, a[1] + d[1] * L * fr], d, nn, tf.w + B.tab.clear, B.bt + B.tab.clear)));
      });
    };
    const frameMarks = (piece, ia, ib) => {
      const marks = [];
      frames.forEach((f) => {
        const a = edgeAtZ(col(ia), piece.A, f.zc), b = edgeAtZ(col(ib), piece.B, f.zc);
        if (a && b) marks.push({ a, b, label: f.name.replace("Bulkhead ", "BH ").replace(/ @.*/, "") });
      });
      const e0 = piece.marks.find((m) => m.label === "STEM"), e1 = piece.marks.find((m) => m.label === "TRANSOM");
      return [e0, e1].filter(Boolean).concat(marks);
    };

    /* --- panels --- */
    strakes.forEach((p, k) => {
      const lowKey = k === 0 ? "keel" : "c" + k, upKey = k === n - 2 ? null : "c" + (k + 1);
      p.holes = []; p.slots = []; p.seams = [];
      const A = p.A, Bn = p.B, mid = centroid(p.poly);
      let lowEdge = A, upEdge = Bn;
      if (stitchOn(lowKey)) p.holes.push(...stitchHoles(A, Bn[6], S));
      if (upKey && stitchOn(upKey)) p.holes.push(...stitchHoles(Bn, A[6], S));
      if (fingerOn(lowKey)) lowEdge = fingerEdge(A, Bn[6], t, B.finger.pitch, 0);
      if (upKey && fingerOn(upKey)) upEdge = fingerEdge(Bn, A[6], t, B.finger.pitch, 1);
      if (stitchOn("stem")) { const c = [A[0], Bn[0]]; p.holes.push(...stitchHoles(c, A[1], endS(S))); }
      if (stitchOn("transom")) { const c = [A[12], Bn[12]]; p.holes.push(...stitchHoles(c, A[11], endS(S))); }
      if (lowEdge !== A || upEdge !== Bn) p.poly = lowEdge.concat(upEdge.slice().reverse());
      slotsFor(p, k, k + 1);
      p.marks = frameMarks(p, k, k + 1);
      p.seams = [{ key: lowKey, method: methodOf(h, B, lowKey, hasKeel) }].concat(upKey ? [{ key: upKey, method: methodOf(h, B, upKey, hasKeel) }] : []);
    });
    if (keelP) {
      const p = keelP; p.holes = []; p.slots = [];
      if (stitchOn("keel")) { p.holes.push(...stitchHoles(p.A, p.B[6], S)); p.holes.push(...stitchHoles(p.B, p.A[6], S)); }
      let lowEdge = p.A, upEdge = p.B;
      if (fingerOn("keel")) { lowEdge = fingerEdge(p.A, p.B[6], t, B.finger.pitch, 1); upEdge = fingerEdge(p.B, p.A[6], t, B.finger.pitch, 1); p.poly = lowEdge.concat(upEdge.slice().reverse()); }
      slotsFor(p, 0, 0);
      p.marks = frameMarks(p, 0, 0);
      p.seams = [{ key: "keel", method: methodOf(h, B, "keel", hasKeel) }];
    }
    /* --- stem and transom plates --- */
    base.filter((p) => p.kind === "end").forEach((p) => {
      p.holes = []; p.slots = [];
      const isStem = p.name === "Stem", key = isStem ? "stem" : "transom";
      const widthX = sizeOf(p.poly)[0];
      if (stitchOn(key) && widthX > 3 * S.setback) {                       // a blade-thin stem is not a plate: nothing to stitch
        const poly = p.poly, ctr = centroid(poly), es = endS(S);
        for (let c = 0; c + 1 < n; c++) {                                  // right-hand edges, lower chine to upper, then the left-hand ones
          p.holes.push(...stitchHoles([poly[c], poly[c + 1]], ctr, es));
          p.holes.push(...stitchHoles([poly[2 * n - 1 - c], poly[2 * n - 2 - c]], ctr, es));
        }
        if (hasKeel) p.holes.push(...stitchHoles([poly[2 * n - 1], poly[0]], ctr, es));
      }
      p.seams = [{ key, method: methodOf(h, B, key, hasKeel) }];
    });
    /* --- frames: rebuilt from the inside of the skin, with tabs, runner notches and (for ribs) the middle cut away --- */
    const frameParts = [], runners = B.runners || [], ribw = B.bulk ? B.bulk.ribw : 0;
    const unitv = (a, b) => { const l = dist2(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const signedArea = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
    const insetPoly = (P, w) => {                                          // mitred inward offset of a counter-clockwise polygon, or null if it folds over
      const N = P.length, out = [];
      for (let i = 0; i < N; i++) {
        const a = P[(i - 1 + N) % N], c = P[i], b = P[(i + 1) % N], e1 = unitv(a, c), e2 = unitv(c, b);
        const n1 = [-e1[1], e1[0]], n2 = [-e2[1], e2[0]], d = Math.max(0.25, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
        out.push([c[0] + (n1[0] + n2[0]) / d * w, c[1] + (n1[1] + n2[1]) / d * w]);
      }
      for (let i = 0; i < N; i++) { const e0 = unitv(P[i], P[(i + 1) % N]), e1 = unitv(out[i], out[(i + 1) % N]); if (e0[0] * e1[0] + e0[1] * e1[1] <= 0.2) return null; }
      return signedArea(out) > 0 ? out : null;
    };
    const clr = B.tab.clear;
    frames.forEach((f) => {
      const ring = ringAt(hi, f.zc); if (ring.length < 2) return;
      const m = ring.length, R = ring.map((r) => [r.x, r.y]);
      const narrow = ring[0].c === 0 && R[0][0] < 0.02;
      const V = [];                                                        // vertices going up the right side, then down the left: { p, c (chine), s (side) }
      ring.forEach((r, j) => V.push({ p: R[j], c: r.c, s: narrow && j === 0 ? 0 : 1 }));
      for (let j = m - 1; j >= (narrow ? 1 : 0); j--) V.push({ p: [-R[j][0], R[j][1]], c: ring[j].c, s: -1 });
      const M = V.length, topR = m - 1, topL = m;
      const panelOfEdge = (a, b) => {
        if (a.s === 0 || b.s === 0 || a.s === b.s) { const c0 = Math.min(a.c, b.c); return Math.abs(a.c - b.c) === 1 ? c0 : null; }   // along one side: the strake between the two chines
        if (a.c === 0 && b.c === 0) return hasKeel ? -1 : null;            // across the bottom: the keel panel
        return null;                                                        // across the top: nothing to join
      };
      let kind = f.type || "solid", rw = ribw, inner = null, fallback = false;
      if (kind !== "solid") {
        inner = insetPoly(V.map((v) => v.p), rw);
        const sz = sizeOf(V.map((v) => v.p));
        if (!inner || Math.min(sz[0], sz[1]) < 2.4 * rw) { kind = "solid"; fallback = true; inner = null; }
      }
      let tabs = 0, notches = 0, path = [], topRIdx = -1, topLIdx = -1;
      for (let k = 0; k < M; k++) {
        const a = V[k], b = V[(k + 1) % M], pa = V[(k - 1 + M) % M].p;
        const e1 = unitv(pa, a.p), e2 = unitv(a.p, b.p), n1 = [-e1[1], e1[0]], n2 = [-e2[1], e2[0]];
        let bis = [n1[0] + n2[0], n1[1] + n2[1]]; { const l = Math.hypot(bis[0], bis[1]) || 1; bis = [bis[0] / l, bis[1] / l]; }
        const edgeBefore = dist2(pa, a.p), edgeAfter = dist2(a.p, b.p);
        if (k === topL) topLIdx = path.length;
        const cn = runners.filter((r) => r.kind === "chine" && r.k === a.c);
        const skipTop = kind === "open" && (k === topR || k === topL);
        if (cn.length && !skipTop) {
          const r = cn[0], kk = r.w + clr, dd = r.d + clr;
          if (edgeBefore > 2 * kk && edgeAfter > 2 * kk) {                  // a corner pocket for a runner that lies along this chine
            const P1 = [a.p[0] - e1[0] * kk, a.p[1] - e1[1] * kk], P4 = [a.p[0] + e2[0] * kk, a.p[1] + e2[1] * kk];
            path.push(P1, [P1[0] + bis[0] * dd, P1[1] + bis[1] * dd], [P4[0] + bis[0] * dd, P4[1] + bis[1] * dd], P4); notches++;
          } else path.push(a.p);
        } else path.push(a.p);
        if (k === topR) topRIdx = path.length - 1;
        if (k === topR && kind === "open") continue;                       // an open rib has no top bar: the path is cut here later
        // along the edge from a to b: tabs into the skin and pockets for runners on the panel
        const pnl = panelOfEdge(a, b), L = edgeAfter;
        if (L < 1e-6) continue;
        const d = unitv(a.p, b.p), on = [d[1], -d[0]], inw = [-on[0], -on[1]], items = [];
        const goingUp = (a.s === 1) || (a.s === 0), flip = !goingUp;
        if (pnl !== null && pnl >= 0) runners.filter((r) => r.kind === "panel" && r.k === pnl).forEach((r) => items.push({ u: L * (flip ? 1 - r.f : r.f), w: r.w + clr, d: r.d + clr, notch: true }));
        if (tabOn && pnl !== null && L >= B.tab.width * 0.8) { const tf = tabFracs(L); tf.fr.forEach((fr) => items.push({ u: L * fr, w: tf.w, d: t, notch: false })); }
        items.sort((x, y) => x.u - y.u);
        const kept = items.filter((it, i) => it.notch || !items.some((o2) => o2.notch && Math.abs(o2.u - it.u) < (o2.w + it.w) / 2 + 0.01));
        kept.forEach((it) => {
          const q = (u, o) => [a.p[0] + d[0] * u + on[0] * o, a.p[1] + d[1] * u + on[1] * o], s0 = it.u - it.w / 2, e0 = it.u + it.w / 2;
          if (s0 < 0.02 || e0 > L - 0.02) return;
          if (it.notch) { path.push(q(s0, 0), q(s0, -it.d), q(e0, -it.d), q(e0, 0)); notches++; }
          else { path.push(q(s0, 0), q(s0, it.d), q(e0, it.d), q(e0, 0)); tabs++; }
        });
      }
      let outline = path, cuts = [];
      if (kind === "closed") cuts = [inner];
      else if (kind === "open") {
        const outer = path.slice(topLIdx).concat(path.slice(0, topRIdx + 1)), innerPath = [];
        for (let k = topR; k >= 0; k--) innerPath.push(inner[k]);          // inner side, from the right arm down and round to the left arm
        for (let k = M - 1; k >= topL; k--) innerPath.push(inner[k]);
        outline = outer.concat(innerPath);
      }
      const all = outline.concat(cuts.flat()), [mx, my] = normPoly(all);
      const piece = { name: f.name, qty: 1, kind: "frame", z: f.z, zc: f.zc, poly: outline.map((q) => [q[0] - mx, q[1] - my]), cuts: cuts.map((c) => c.map((q) => [q[0] - mx, q[1] - my])), centre: -mx, ox: mx, oy: my, holes: [], slots: [], marks: [], tabs, notches, thick: B.bt, ring: kind, fallback };
      piece.size = sizeOf(piece.poly); frameParts.push(piece);
    });
    /* --- runners: strips of wood that lie along the inside of the skin and pass through the notches --- */
    const runnerParts = [];
    runners.forEach((r, ri) => {
      let L = 0; const f = (i) => (r.kind === "chine" ? inner[i][r.k] : [0, 1, 2].map((q) => inner[i][r.k][q] * (1 - r.f) + inner[i][r.k + 1][q] * r.f));
      for (let i = 1; i < 13; i++) L += Math.hypot(...sub3(f(i), f(i - 1)));
      const qty = r.kind === "chine" && r.k === 0 && !hasKeel ? 1 : 2;
      const nm = r.name || (r.kind === "chine" ? (r.k === 0 ? "Keel runner" : r.k === n - 1 ? "Sheer clamp" : "Chine runner " + r.k) : "Panel runner " + (r.k + 1));
      runnerParts.push({ name: nm, qty, kind: "runner", stock: true, poly: [[0, 0], [L, 0], [L, r.w], [0, r.w]], depth: r.d, holes: [], slots: [], cuts: [], marks: [], size: [L, r.w], seams: [], runner: r });
    });
    /* --- backing strips for butt joints --- */
    const strips = [];
    const addStrip = (key, name, k, qty) => {
      if (methodOf(h, B, key, hasKeel) !== "butt") return;
      let L = 0; for (let i = 1; i < 13; i++) L += Math.hypot(...sub3(h.virt[i][k], h.virt[i - 1][k]));
      const w = B.strip.width;
      strips.push({ name, qty, kind: "strip", poly: [[0, 0], [L, 0], [L, w], [0, w]], holes: [], slots: [], marks: [], size: [L, w], seams: [] });
    };
    if (n > 2) { addStrip("keel", "Keel strip", 0, hasKeel ? 2 : 1); for (let k = 1; k <= n - 2; k++) addStrip("c" + k, "Chine strip " + k, k, 2); }
    else addStrip("keel", "Keel strip", 0, 1);

    const deck = base.filter((p) => p.kind === "deck"), stem = base.filter((p) => p.kind === "end" && p.name === "Stem"), transom = base.filter((p) => p.kind === "end" && p.name === "Transom");
    const ends = [].concat(strakes, keelP ? [keelP] : [], deck, stem, frameParts, transom, strips, runnerParts);
    ends.forEach((p) => { p.size = sizeOf(p.poly); p.chineLen = p.A ? [polyLen(p.A), polyLen(p.B)] : null; p.holes = p.holes || []; p.slots = p.slots || []; p.cuts = p.cuts || []; p.marks = p.marks || []; });
    // make every part start at (0, 0)
    ends.forEach((p) => { const [mx, my] = normPoly(p.poly.concat(p.slots.flat())); if (Math.abs(mx) > 1e-9 || Math.abs(my) > 1e-9) shiftPiece(p, -mx, -my); p.size = sizeOf(p.poly); });
    return ends;
  }
  const endS = (S) => Object.assign({}, S, { pitch: S.pitch * 0.8, margin: S.margin * 0.6 });

  /* The assembled skeleton for the construction view: the cut bulkheads as plates at their stations, the runners as paths, and the
     inside of the skin. Coordinates are the hull's own (x out, y up, z aft), inches. */
  function construction(h, B, parts) {
    parts = parts || patterns(h, B);
    const t = Math.max(0, B.t), inner = innerSurface(h, t), n = h.n, hasKeel = Math.max(...h.virt.map((s) => s[0][0])) > 0.125;
    const frames = parts.filter((p) => p.kind === "frame" && p.ox !== undefined).map((p) => ({
      name: p.name, zc: p.zc, t: B.bt, ring: p.ring,
      outline: p.poly.map((q) => [q[0] + p.ox, q[1] + p.oy]), cuts: p.cuts.map((c) => c.map((q) => [q[0] + p.ox, q[1] + p.oy])),
    }));
    const runners = (B.runners || []).map((r) => {
      const path = [];
      for (let i = 0; i < 13; i++) path.push(r.kind === "chine" ? inner[i][r.k].slice() : [0, 1, 2].map((q) => inner[i][r.k][q] * (1 - r.f) + inner[i][r.k + 1][q] * r.f));
      const both = !(r.kind === "chine" && r.k === 0 && !hasKeel);
      return { w: r.w, d: r.d, paths: both ? [path, path.map((p) => [-p[0], p[1], p[2]])] : [path] };
    });
    const ends = ["Stem", "Transom"].map((nm, i) => { const bh = i ? 4 : 0, R = h.main[bh]; return { name: nm, ring: R.map((p) => p.slice()).concat(R.slice().reverse().map((p) => [-p[0], p[1], p[2]])) }; });
    return { frames, runners, ends, inner };
  }

  /* a short plain-words summary of what the joinery adds up to */
  function summary(parts) {
    let holes = 0, slots = 0, tabs = 0, notches = 0, bulkheads = 0;
    parts.forEach((p) => { holes += (p.holes ? p.holes.length : 0) * (p.qty || 1); slots += (p.slots ? p.slots.length : 0) * (p.qty || 1); tabs += (p.tabs || 0) * (p.qty || 1); notches += (p.notches || 0) * (p.qty || 1); if (p.kind === "frame") bulkheads++; });
    return { holes, slots, tabs, notches, bulkheads };
  }

  HC.build = { FRAME_TYPES, frameList, construction, MATERIALS, SEAM_METHODS, defaults, matOf, skinWeightLb, methodOf, innerSurface, patterns, summary, stitchHoles, fingerEdge, positions };
  if (typeof module !== "undefined" && module.exports) module.exports = HC.build;
})(typeof window !== "undefined" ? window : globalThis);

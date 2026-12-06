"use strict";
/* Hull Designer: the maths. A web version of Gregg Carlson's "Hulls" (Carlson Design) for hard-chine plywood boats.
   No page code in here: it runs in the browser (window.HullCore) and in Node (tests/hulls.test.js).

   A hull is `n` chines (1 = keel line ... n = sheer) crossing 5 main bulkheads (stem ... transom).
   Every point is [x, y, z] in inches: x out from the centreline, y up from the keel, z aft from the stem.
   Only one side is stored; the other is its mirror. Between the main bulkheads 8 more "virtual" sections are faired
   (13 in all), exactly as the original does. The file format is the original's .hul text format (one value per line). */
(function (root) {
  const MINN = 2, MAXN = 10;
  const num = (v) => { v = parseFloat(v); return isFinite(v) ? v : 0; };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  /* ---------- the hull record ---------- */
  function blank(n) {
    n = clamp(n | 0, MINN, MAXN);
    const sec = () => Array.from({ length: n }, () => [0, 0, 0]);
    return {
      n, main: [0, 1, 2, 3, 4].map(sec), auto: true, virt: Array.from({ length: 13 }, sec),
      frames: [0, 0, 0, 0, 0, 0, 0, 0],
      rig: { mast: 0, gooseneck: 0, stepz: 0, luff: 0, headl: 0, heada: 0, foot: 0, deckStep: false, keelStep: false },
      designer: "", info: "", email: "", date: "", dimFlag: 0, ballast: { w: 0, x: 0, y: 0, z: 0 }, lock: false,
    };
  }

  /* A small 12 ft three-chine skiff to start from (my own numbers, not one of the library designs). */
  function starter() {
    const h = blank(3);
    const P = [
      [[0.01, 8, 6], [0.01, 14.5, 3.5], [0.01, 22, 0]],
      [[0.01, 3.2, 30], [15.5, 8.5, 30], [20.5, 21.5, 30]],
      [[0.01, 0, 72], [22, 3.6, 72], [24, 19.5, 72]],
      [[0.01, 0.4, 112], [21, 4.4, 112], [22.5, 19.8, 112]],
      [[0.01, 4, 144], [17, 7.5, 145], [18, 20.5, 146]],
    ];
    h.main = P;
    h.frames = [36, 72, 108, 0, 0, 0, 0, 0];
    h.designer = "HomeDrop"; h.info = "12 ft three-chine skiff (starter)";
    h.date = new Date().toISOString().slice(0, 10);
    fair(h);
    return h;
  }

  /* ---------- the .hul text format ---------- */
  function parse(text) {
    const L = String(text).split(/\r?\n/);
    let i = 0;
    const n = () => num(L[i++]);
    const s = () => (L[i++] || "").trim();
    const b = () => { const t = String(L[i++] || "").trim().toLowerCase(); return t === "true" || (t !== "" && t !== "false" && num(t) !== 0); };
    const N = Math.round(n());
    if (!(N >= MINN && N <= MAXN) || L.length < 5 * N * 3 + 1) throw new Error("This does not look like a Hulls design file.");
    const h = blank(N);
    for (let bh = 0; bh < 5; bh++) for (let c = 0; c < N; c++) h.main[bh][c] = [n(), n(), n()];
    h.auto = i >= L.length || L.slice(i).every((t) => t.trim() === "") ? true : n() !== 0;
    for (let bh = 0; bh < 13; bh++) for (let c = 0; c < N; c++) h.virt[bh][c] = [n(), n(), n()];
    for (let k = 0; k < 8; k++) h.frames[k] = n();
    const r = h.rig;
    r.mast = n(); r.gooseneck = n(); r.stepz = n(); r.luff = n(); r.headl = n(); r.heada = n(); r.foot = n();
    r.deckStep = b(); r.keelStep = b();
    h.designer = s(); h.info = s(); h.email = s(); h.date = s();
    h.dimFlag = n();
    h.ballast = { w: n(), x: n(), y: n(), z: n() };
    if (h.auto) fair(h); else if (h.virt.every((sec) => sec.every((p) => !p[0] && !p[1] && !p[2]))) fair(h);
    return h;
  }

  const fmt = (v) => String(Math.round(v * 1e6) / 1e6);
  /* opts.compact: leave the faired sections as zeros (the program refills them on load); smaller for storing. */
  function serialize(h, opts) {
    const o = [], put = (v) => o.push(" " + fmt(v) + " ");
    o.push(" " + h.n + " ");
    for (let bh = 0; bh < 5; bh++) for (let c = 0; c < h.n; c++) h.main[bh][c].forEach(put);
    o.push(h.auto ? "-1" : "0");
    for (let bh = 0; bh < 13; bh++) for (let c = 0; c < h.n; c++) (opts && opts.compact && h.auto ? [0, 0, 0] : h.virt[bh][c]).forEach(put);
    for (let k = 0; k < 8; k++) put(h.frames[k] || 0);
    const r = h.rig;
    [r.mast, r.gooseneck, r.stepz, r.luff, r.headl, r.heada, r.foot].forEach((v) => o.push(fmt(v || 0)));
    o.push(r.deckStep ? "-1" : "0", r.keelStep ? "-1" : "0");
    o.push(clean(h.designer), clean(h.info), clean(h.email), clean(h.date));
    put(h.dimFlag || 0);
    const bl = h.ballast; put(bl.w); put(bl.x); put(bl.y); put(bl.z);
    return o.join("\r\n") + "\r\n";
  }
  const clean = (t) => String(t || "").replace(/[\r\n]+/g, " ");

  /* ---------- fairing: a smooth curve through the 5 main points of each chine ---------- */
  function naturalSpline(ts, ys) {
    const n = ts.length, h = [], M = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) h.push(ts[i + 1] - ts[i]);
    if (n > 2) {
      const B = [], C = [], R = [];
      for (let i = 1; i < n - 1; i++) { B[i] = 2 * (h[i - 1] + h[i]); C[i] = h[i]; R[i] = 6 * ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1]); }
      for (let i = 2; i < n - 1; i++) { const w = h[i - 1] / B[i - 1]; B[i] -= w * C[i - 1]; R[i] -= w * R[i - 1]; }
      for (let i = n - 2; i >= 1; i--) M[i] = (R[i] - (i < n - 2 ? C[i] * M[i + 1] : 0)) / B[i];
    }
    return (t) => {
      let i = 0; while (i < n - 2 && t > ts[i + 1]) i++;
      const x = t - ts[i], d = ts[i + 1] - t;
      return M[i] * d ** 3 / (6 * h[i]) + M[i + 1] * x ** 3 / (6 * h[i]) + (ys[i] / h[i] - M[i] * h[i] / 6) * d + (ys[i + 1] / h[i] - M[i + 1] * h[i] / 6) * x;
    };
  }
  /* Rebuild the 13 sections from the 5 main ones (only when "auto-spline" is on). The 5 main sections are kept exactly. */
  function fair(h) {
    if (!h.auto) {                                     // hand-set sections: only keep the 5 main ones in step
      for (let b = 0; b < 13; b += 3) for (let c = 0; c < h.n; c++) h.virt[b][c] = h.main[b / 3][c].slice();
      return h;
    }
    for (let c = 0; c < h.n; c++) {
      const P = h.main.map((s) => s[c]);
      const ts = [0];
      for (let i = 1; i < 5; i++) ts.push(ts[i - 1] + Math.max(dist(P[i], P[i - 1]), 1e-6));
      const f = [0, 1, 2].map((k) => naturalSpline(ts, P.map((p) => p[k])));
      for (let b = 0; b < 13; b++) {
        if (b % 3 === 0) { h.virt[b][c] = P[b / 3].slice(); continue; }
        const seg = Math.floor(b / 3), t = ts[seg] + (ts[seg + 1] - ts[seg]) * ((b % 3) / 3);
        h.virt[b][c] = f.map((g) => g(t));
      }
    }
    return h;
  }

  /* ---------- measurements ---------- */
  function bounds(h) {
    const b = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9 };
    h.virt.forEach((s) => s.forEach((p) => {
      b.minX = Math.min(b.minX, p[0]); b.maxX = Math.max(b.maxX, p[0]);
      b.minY = Math.min(b.minY, p[1]); b.maxY = Math.max(b.maxY, p[1]);
      b.minZ = Math.min(b.minZ, p[2]); b.maxZ = Math.max(b.maxZ, p[2]);
    }));
    b.loa = b.maxZ - b.minZ; b.beam = 2 * b.maxX; b.depth = b.maxY - b.minY;
    return b;
  }
  const meanZ = (h, bh) => h.main[bh].reduce((a, p) => a + p[2], 0) / h.n;
  const stations = (h) => [0, 1, 2, 3, 4].map((b) => meanZ(h, b));
  function scale(h, f) {
    [h.main, h.virt].forEach((set) => set.forEach((s) => s.forEach((p) => { p[0] *= f; p[1] *= f; p[2] *= f; })));
    h.frames = h.frames.map((v) => v * f);
    const bl = h.ballast; bl.x *= f; bl.y *= f; bl.z *= f;
    return h;
  }
  function rescaleLOA(h, loa) { const L = bounds(h).loa; if (L > 0 && loa > 0) scale(h, loa / L); return h; }

  /* ---------- editing ---------- */
  /* Move one node. The three middle bulkheads stay flat and vertical (every chine shares one Z) unless `lock` is on. */
  function moveNode(h, bh, c, x, y, z) {
    const p = h.main[bh][c];
    p[0] = Math.max(0, x); p[1] = y;
    if (z !== undefined && !h.lock) {
      if (bh >= 1 && bh <= 3) setStation(h, bh, z, true); else p[2] = Math.max(0, z);
    }
    fair(h);
  }
  function setStation(h, bh, z, noFair) {
    if (bh >= 1 && bh <= 3) {
      const lo = meanZ(h, bh - 1) + 0.05, hi = meanZ(h, bh + 1) - 0.05;
      z = clamp(z, Math.min(lo, hi), Math.max(lo, hi));
    } else z = Math.max(0, z);
    h.main[bh].forEach((p) => { p[2] = z; });     // enter a station for the stem or transom and it goes plumb again
    if (!noFair) fair(h);
  }
  /* Change the number of chines, keeping the shape (new chines are picked off the old ones). */
  function setChines(h, n) {
    n = clamp(n | 0, MINN, MAXN);
    if (n === h.n) return h;
    const out = blank(n);
    for (let bh = 0; bh < 5; bh++) for (let c = 0; c < n; c++) {
      const u = c * (h.n - 1) / (n - 1), i = Math.min(Math.floor(u), h.n - 2), t = u - i;
      out.main[bh][c] = [0, 1, 2].map((k) => h.main[bh][i][k] * (1 - t) + h.main[bh][i + 1][k] * t);
    }
    const keep = h; h = Object.assign(keep, { n, main: out.main, virt: out.virt });
    fair(h);
    return h;
  }

  /* ---------- "5-4+" style numbers: inches and eighths (+ or - a sixteenth), or plain decimals ---------- */
  function parseDim(t) {
    t = String(t == null ? "" : t).trim();
    if (t === "") return NaN;
    let m = /^(-?)(\d+(?:\.\d+)?|\.\d+)\s*-\s*(\d+)\s*([+-])?$/.exec(t);          // 5-4  5-4+
    if (m) return (m[1] ? -1 : 1) * (parseFloat(m[2]) + parseInt(m[3], 10) / 8 + (m[4] === "+" ? 1 / 16 : m[4] === "-" ? -1 / 16 : 0));
    m = /^(-?)(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(t);                               // 5 1/2
    if (m) return (m[1] ? -1 : 1) * (parseInt(m[2], 10) + parseInt(m[3], 10) / parseInt(m[4], 10));
    m = /^(-?\d+(?:\.\d+)?|-?\.\d+)\s*([+-])$/.exec(t);                           // 5.5+  (a sixteenth over/under)
    if (m) return parseFloat(m[1]) + (m[2] === "+" ? 1 / 16 : -1 / 16);
    return /^-?(\d+(\.\d*)?|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
  }
  function toEighths(v) {
    const neg = v < 0; v = Math.abs(v);
    const sx = Math.round(v * 16);                    // nearest sixteenth
    const whole = Math.floor(sx / 16), rem = sx % 16, e = Math.floor(rem / 2), plus = rem % 2;
    return (neg ? "-" : "") + whole + "-" + e + (plus ? "+" : "");
  }

  /* ---------- sections cut anywhere along the length ---------- */
  function chinePoint(h, c, z) {
    for (let b = 0; b < 12; b++) {
      const a = h.virt[b][c], d = h.virt[b + 1][c];
      const lo = Math.min(a[2], d[2]), hi = Math.max(a[2], d[2]);
      if (z < lo - 1e-9 || z > hi + 1e-9) continue;
      const t = hi - lo < 1e-9 ? 0 : (z - a[2]) / (d[2] - a[2]);
      return [a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t];
    }
    return null;
  }
  /* The closed outline (both sides) of the hull at station z. Chines that have not started yet at this z (a raked
     stem) are skipped, and the bottom is closed straight across. */
  function sectionPoly(h, z) {
    const r = [];
    for (let c = 0; c < h.n; c++) { const p = chinePoint(h, c, z); if (p) r.push(p); }
    if (r.length < 2) return null;
    return r.concat(r.slice().reverse().map((p) => [-p[0], p[1]]));
  }
  const sideSection = (h, z) => { const r = []; for (let c = 0; c < h.n; c++) { const p = chinePoint(h, c, z); if (p) r.push(p); } return r; };

  /* ---------- water: displacement, centres, righting arm ---------- */
  function clipArea(poly, a, b, k) {          // part of the polygon with a*x + b*y <= k : area and centroid
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const fp = a * p[0] + b * p[1] - k, fq = a * q[0] + b * q[1] - k;
      if (fp <= 0) out.push(p);
      if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    let A = 0, cx = 0, cy = 0, minX = 1e9, maxX = -1e9;
    for (let i = 0; i < out.length; i++) {
      const p = out[i], q = out[(i + 1) % out.length], cr = p[0] * q[1] - q[0] * p[1];
      A += cr; cx += (p[0] + q[0]) * cr; cy += (p[1] + q[1]) * cr;
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    }
    A /= 2;
    if (Math.abs(A) < 1e-9) return { a: 0, cx: 0, cy: 0, w: 0 };
    return { a: Math.abs(A), cx: cx / (6 * A), cy: cy / (6 * A), w: maxX - minX };
  }
  /* The water surface is the plane  -sin(heel)*x + cos(heel)*cos(pitch)*y - cos(heel)*sin(pitch)*z = d
     (heel positive = starboard side down, pitch positive = bow up). */
  function slices(h, nSlice) {
    const b = bounds(h), out = [], dz = (b.maxZ - b.minZ) / nSlice;
    for (let i = 0; i < nSlice; i++) { const z = b.minZ + dz * (i + 0.5); out.push({ z, dz, poly: sectionPoly(h, z) }); }
    return out;
  }
  function wet(h, sl, heel, pitch, d) {
    const th = heel * Math.PI / 180, ph = pitch * Math.PI / 180;
    const a = -Math.sin(th), bb = Math.cos(th) * Math.cos(ph), cz = -Math.cos(th) * Math.sin(ph);
    let V = 0, mx = 0, my = 0, mz = 0, z0 = 1e9, z1 = -1e9, bwl = 0;
    for (const s of sl) {
      if (!s.poly) continue;
      const g = clipArea(s.poly, a, bb, d - cz * s.z);
      if (g.a <= 1e-9) continue;
      const v = g.a * s.dz; V += v; mx += v * g.cx; my += v * g.cy; mz += v * s.z;
      z0 = Math.min(z0, s.z - s.dz / 2); z1 = Math.max(z1, s.z + s.dz / 2); bwl = Math.max(bwl, g.w);
    }
    return { vol: V, cb: V > 0 ? [mx / V, my / V, mz / V] : [0, 0, 0], lwl: V > 0 ? z1 - z0 : 0, bwl };
  }
  const FRESH = 62.4 / 1728, SALT = 64 / 1728;   // pounds per cubic inch
  /* opts: {heel, pitch, wl (water height at the middle of the hull, when `load` is not given), load (lb), salt}.
     Returns volume (in^3), weight, centres and the righting arm. Units are inches. */
  function hydro(h, opts) {
    opts = opts || {};
    const heel = opts.heel || 0, pitch = opts.pitch || 0, dens = opts.salt ? SALT : FRESH;
    const sl = slices(h, 90), bd = bounds(h);
    const zm = (bd.minZ + bd.maxZ) / 2, th = heel * Math.PI / 180, ph = pitch * Math.PI / 180;
    const cb = Math.cos(th) * Math.cos(ph), cz = -Math.cos(th) * Math.sin(ph), a = -Math.sin(th);
    const dAt = (wl) => cb * wl + cz * zm;                           // plane constant for water height wl at the middle
    const whole = wet(h, sl, 0, 0, bd.maxY + 1e6);                   // the whole hull (to the sheer)
    let wl, W;
    if (opts.load != null && opts.load !== "") {
      W = Math.max(0, num(opts.load));
      const want = W / dens;
      if (want >= whole.vol) wl = bd.maxY + 1e3;
      else {
        let lo = bd.minY - 1, hi = bd.maxY + 1;                      // plane constant bounds found by value, then bisect
        let dl = dAt(lo) - Math.abs(a) * bd.maxX * 2, dh = dAt(hi) + Math.abs(a) * bd.maxX * 2;
        for (let i = 0; i < 50; i++) { const m = (dl + dh) / 2; if (wet(h, sl, heel, pitch, m).vol < want) dl = m; else dh = m; }
        wl = ((dl + dh) / 2 - cz * zm) / cb;
      }
    } else { wl = num(opts.wl); W = null; }
    const w = wet(h, sl, heel, pitch, dAt(wl));
    if (W == null) W = w.vol * dens;
    const cg = whole.cb;
    const e = [Math.cos(th), Math.sin(th)];
    const gz = (w.cb[0] - cg[0]) * e[0] + (w.cb[1] - cg[1]) * e[1];  // righting arm (positive = rights the boat)
    const draft = Math.max(0, wl - bd.minY);
    const cbk = w.lwl * w.bwl * draft > 0 ? w.vol / (w.lwl * w.bwl * draft) : 0;
    return { wl, vol: w.vol, weight: W, cb: w.cb, cg, hullVol: whole.vol, lwl: w.lwl, bwl: w.bwl, draft, cbk, gz, sinks: wl >= bd.maxY, dens };
  }


  /* ---------- weights on board: where the boat settles ---------- */
  /* height of the inside of the bottom at sideways position x and station z */
  function floorY(h, x, z) {
    const bd = bounds(h); z = clamp(z, bd.minZ, bd.maxZ);
    const r = sideSection(h, z); if (!r.length) return bd.minY;
    const ax = Math.abs(x);
    if (ax <= r[0][0]) return r[0][1];
    for (let i = 0; i + 1 < r.length; i++) {
      const a = r[i], b = r[i + 1];
      if (ax >= Math.min(a[0], b[0]) && ax <= Math.max(a[0], b[0]) && Math.abs(b[0] - a[0]) > 1e-9) return a[1] + (b[1] - a[1]) * (ax - a[0]) / (b[0] - a[0]);
    }
    return r[r.length - 1][1];
  }
  const sheerY = (h, z) => { const bd = bounds(h), p = chinePoint(h, h.n - 1, clamp(z, bd.minZ, bd.maxZ)); return p ? p[1] : bd.maxY; };
  /* half beam at station z (the widest chine) */
  const halfBeamAt = (h, z) => { const bd = bounds(h), r = sideSection(h, clamp(z, bd.minZ, bd.maxZ)); return r.length ? Math.max(...r.map((p) => p[0])) : 0; };
  /* A rough weight for the empty hull, in pounds, from the panel area. Full size: 3/8 in marine ply with framing and epoxy.
     For a model pass o.arealKgM2 (skin weight per square metre, e.g. 1.0 for 1.5 mm ply); a 1.35 allowance covers frames and finish.
     Areas are taken to be in inches. */
  function estimateHullWeight(h, o) {
    let a = 0; patterns(h).forEach((p) => { if (!p.optional && p.kind !== "frame" && p.kind !== "end") a += area(p.poly) * (p.qty || 1); });
    if (o && o.arealKgM2 > 0) { const lb = a * 0.00064516 * o.arealKgM2 * 1.35 * 2.20462; return Math.max(0.001, Number(lb.toPrecision(2))); }
    return Math.max(5, Math.round(a / 144 * 0.75 * 1.45 / 5) * 5);
  }
  /* How the boat floats with its own weight (hullW, centre of gravity at the middle of the hull volume) plus loads
     [{w, x, y, z}] (pounds; hull coordinates, x negative = port).
       opts.auto       find the heel and pitch the boat settles at (default); otherwise use opts.heel / opts.pitch
       opts.fast       fewer slices, for dragging
     The boat settles where the centre of buoyancy sits straight under the centre of gravity. */
  function floatBoat(h, opts) {
    opts = opts || {};
    const dens = opts.salt ? SALT : FRESH, fast = !!opts.fast, sl = slices(h, fast ? 32 : 60), NB = fast ? 22 : 34;
    const bd = bounds(h), whole = wet(h, sl, 0, 0, bd.maxY + 1e6), zm = (bd.minZ + bd.maxZ) / 2;
    const loads = (opts.loads || []).filter((l) => l && l.w > 0), hullW = Math.max(0, num(opts.hullW));
    let W = hullW, mx = hullW * whole.cb[0], my = hullW * whole.cb[1], mz = hullW * whole.cb[2];
    loads.forEach((l) => { W += l.w; mx += l.w * l.x; my += l.w * l.y; mz += l.w * l.z; });
    const cg = W > 0 ? [mx / W, my / W, mz / W] : whole.cb.slice(), want = W / dens;
    const R = { weight: W, cg, hullVol: whole.vol, dens, hullW, loadW: W - hullW, converged: true, stable: true, sinks: false, heel: 0, pitch: 0 };
    if (!(want > 0)) return Object.assign(R, { wl: bd.minY, vol: 0, cb: [0, 0, 0], lwl: 0, bwl: 0, draft: 0, cbk: 0, gz: 0, fore: 0, aft: 0, free: { min: 99, at: "", transom: 99 }, d: 0, a: 0, b: 1, c: 0 });
    if (want >= whole.vol * 0.999) return Object.assign(R, { sinks: true, wl: bd.maxY + 1e3, vol: whole.vol, cb: whole.cb, lwl: whole.lwl, bwl: whole.bwl, draft: bd.maxY - bd.minY, cbk: 0, gz: 0, fore: 0, aft: 0, free: { min: -1, at: "everywhere", transom: -1 }, d: 0, a: 0, b: 1, c: 0 });
    const D = Math.PI / 180;
    const frame = (th, ph) => {
      const a = -Math.sin(th * D), b = Math.cos(th * D) * Math.cos(ph * D), c = -Math.cos(th * D) * Math.sin(ph * D);
      const e1 = [Math.cos(th * D), Math.sin(th * D) * Math.cos(ph * D), -Math.sin(th * D) * Math.sin(ph * D)], n = [a, b, c];
      const e2 = [e1[1] * n[2] - e1[2] * n[1], e1[2] * n[0] - e1[0] * n[2], e1[0] * n[1] - e1[1] * n[0]];   // e1 x n: along the boat, aft
      return { a, b, c, e1, e2 };
    };
    const solveD = (th, ph) => {
      const f = frame(th, ph); let lo = 1e9, hi = -1e9;
      h.virt.forEach((s) => s.forEach((p) => { for (const x of [p[0], -p[0]]) { const v = f.a * x + f.b * p[1] + f.c * p[2]; lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
      lo -= 1; hi += 1;
      for (let i = 0; i < NB; i++) { const m = (lo + hi) / 2; if (wet(h, sl, th, ph, m).vol < want) lo = m; else hi = m; }
      const d = (lo + hi) / 2; return { f, d, w: wet(h, sl, th, ph, d) };
    };
    const err = (th, ph) => {
      const s = solveD(th, ph), df = [s.w.cb[0] - cg[0], s.w.cb[1] - cg[1], s.w.cb[2] - cg[2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
      return { f1: dot(df, s.f.e1), f2: dot(df, s.f.e2), s };
    };
    let th = num(opts.heel), ph = num(opts.pitch), sol, capsize = null;
    if (opts.auto === false) sol = err(th, ph);
    else {
      const tol = Math.max(1e-4 * bd.loa, 1e-5), dh = 0.3;
      const settle = (t0, p0) => {                                          // quick: Newton on heel and trim together
        let t = t0, p = p0, r = err(t, p), J = null;
        for (let it = 0; it < 26; it++) {
          if (Math.abs(r.f1) < tol && Math.abs(r.f2) < tol) return { t, p, r, ok: true, J };
          const r1 = err(t + dh, p), r2 = err(t, p + dh);
          J = [[(r1.f1 - r.f1) / dh, (r2.f1 - r.f1) / dh], [(r1.f2 - r.f2) / dh, (r2.f2 - r.f2) / dh]];
          const det = J[0][0] * J[1][1] - J[0][1] * J[1][0]; if (Math.abs(det) < 1e-12) break;
          let dt = (-r.f1 * J[1][1] + r.f2 * J[0][1]) / det, dp = (-J[0][0] * r.f2 + J[1][0] * r.f1) / det;
          const m = Math.max(Math.abs(dt), Math.abs(dp)); if (m > 6) { dt *= 6 / m; dp *= 6 / m; }
          t = clamp(t + dt, -80, 80); p = clamp(p + dp, -35, 35); r = err(t, p);
        }
        return { t, p, r, ok: false, J };
      };
      const sane = (s) => s.ok && s.J && s.J[0][0] > 0 && Math.abs(s.t) < 55 && s.r.s.w.vol > 0;
      let best = settle(0, 0);
      const swamped = (s) => { const f = s.r.s.f, d = s.r.s.d; for (let b = 0; b < 13; b++) for (const sg of [1, -1]) { const p = h.virt[b][h.n - 1]; if (p[1] < (d - f.a * sg * p[0] - f.c * p[2]) / f.b) return true; } return false; };
      if (!sane(best) || swamped(best)) {
        /* slow but sure: tip the boat through a range of heel angles, letting the trim settle at each, and look for where it balances */
        const trimAt = (t) => { let p = 0, r = err(t, p); for (let i = 0; i < 10 && Math.abs(r.f2) > tol; i++) { const r2 = err(t, p + dh), sl = (r2.f2 - r.f2) / dh; if (Math.abs(sl) < 1e-9) break; p = clamp(p - r.f2 / sl, -35, 35); r = err(t, p); } return { p, r }; };
        const steps = []; for (let t = -75; t <= 75; t += 5) steps.push(Object.assign({ t }, trimAt(t)));
        let root = null;
        for (let i = 0; i + 1 < steps.length; i++) {
          const A = steps[i], B = steps[i + 1];
          if (A.r.f1 < 0 && B.r.f1 >= 0 && A.r.s.w.vol > 0 && B.r.s.w.vol > 0) {      // crossing upward: a stable balance point
            let lo = A, hi = B;
            for (let k = 0; k < 14; k++) { const m = trimAt((lo.t + hi.t) / 2); m.t = (lo.t + hi.t) / 2; if (m.r.f1 < 0) lo = m; else hi = m; }
            const cand = hi; if (!root || Math.abs(cand.t) < Math.abs(root.t)) root = cand;
          }
        }
        if (root && !swamped({ r: root.r })) best = { t: root.t, p: root.p, r: root.r, ok: true, J: [[1]] };
        else if (root) best = { t: root.t, p: root.p, r: root.r, ok: true, J: [[1]], swamp: true };
        else {                                                               // nowhere to balance: it goes over
          const dir = steps.length && steps[Math.floor(steps.length / 2)].r.f1 > 0 ? -1 : 1, t = dir * 60, tr = trimAt(t);
          best = { t, p: tr.p, r: tr.r, ok: false, J: [[-1]] }; capsize = dir > 0 ? "starboard" : "port";
        }
      }
      th = best.t; ph = best.p; sol = best.r;
      R.converged = best.ok; R.stable = !!(best.J ? best.J[0][0] > 0 : true);
    }
    R.capsize = capsize;
    const f = sol.s.f, d = sol.s.d, w = sol.s.w, wlAt = (x, z) => (d - f.a * x - f.c * z) / f.b;
    const sheer = (b, x) => h.virt[b][h.n - 1][1] - wlAt(x, h.virt[b][h.n - 1][2]);
    let fmin = 1e9, at = "";
    for (let b = 0; b < 13; b++) for (const sgn of [1, -1]) { const x = sgn * h.virt[b][h.n - 1][0], v = sheer(b, x); if (v < fmin) { fmin = v; at = b === 0 ? "the bow" : b === 12 ? "the transom" : (sgn > 0 ? "the starboard side" : "the port side") + " at station " + Math.round(h.virt[b][h.n - 1][2]); } }
    const tf = Math.min(sheer(12, h.virt[12][h.n - 1][0]), sheer(12, -h.virt[12][h.n - 1][0]));
    const draft = Math.max(0, wlAt(0, zm) - bd.minY), cbk = w.lwl * w.bwl * draft > 0 ? w.vol / (w.lwl * w.bwl * draft) : 0;
    return Object.assign(R, {
      heel: th, pitch: ph, wl: wlAt(0, zm), vol: w.vol, cb: w.cb, lwl: w.lwl, bwl: w.bwl, draft, cbk, gz: sol.f1,
      fore: Math.max(0, wlAt(0, h.virt[0][0][2]) - h.virt[0][0][1]), aft: Math.max(0, wlAt(0, h.virt[12][0][2]) - h.virt[12][0][1]),
      free: { min: fmin, at, transom: tf }, d, a: f.a, b: f.b, c: f.c, sinks: fmin < 0 && false,
    });
  }

  /* ---------- patterns: flatten every panel ---------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  /* put a new point `p` on the plane, knowing its distance da from placed point A and db from B, on the side away from `away` */
  function place(A, B, da, db, away) {
    const dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy);
    if (d < 1e-6) return [A[0] + da, A[1]];          // the two chines meet in a point here: any direction will do
    let x = (da * da - db * db + d * d) / (2 * d);
    const hh = Math.sqrt(Math.max(0, da * da - x * x));
    const ux = dx / d, uy = dy / d, px = A[0] + ux * x, py = A[1] + uy * x;
    const c1 = [px - uy * hh, py + ux * hh], c2 = [px + uy * hh, py - ux * hh];
    const side = (q) => (B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0]);
    let sa = away ? side(away) : 0;
    if (Math.abs(sa) < 1e-9) sa = -1;
    return side(c1) * sa < 0 ? c1 : c2;
  }
  /* unroll a ribbon between two 3-D point lists (a[i], b[i]) into 2-D, triangle by triangle */
  function unrollStrip(a, b) {
    const m = a.length, A = [], B = [];
    A[0] = [0, 0]; B[0] = [0, dist(a[0], b[0])];
    for (let i = 0; i < m - 1; i++) {
      // triangle (A_i, B_i, A_i+1), then (B_i, B_i+1, A_i+1); each new point goes on the far side of the last triangle
      A[i + 1] = place(A[i], B[i], dist(a[i], a[i + 1]), dist(b[i], a[i + 1]), i === 0 ? [-1, B[0][1] / 2] : B[i - 1]);
      B[i + 1] = place(B[i], A[i + 1], dist(b[i], b[i + 1]), dist(a[i + 1], b[i + 1]), A[i]);
    }
    return { A, B };
  }
  function orient(pts, a0, a1) {   // rotate so a0 -> a1 lies along +x, and the piece sits above it
    const ang = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]), c = Math.cos(-ang), s = Math.sin(-ang);
    let r = pts.map((p) => [(p[0] - a0[0]) * c - (p[1] - a0[1]) * s, (p[0] - a0[0]) * s + (p[1] - a0[1]) * c]);
    return r;
  }
  function shapeFromStrip(S, label, qty, extra) {
    const m = S.A.length;
    const all = S.A.concat(S.B);
    const rot = orient(all, S.A[0], S.A[m - 1]);
    let A = rot.slice(0, m), B = rot.slice(m);
    const meanB = B.reduce((t, p) => t + p[1], 0) / m, meanA = A.reduce((t, p) => t + p[1], 0) / m;
    if (meanB < meanA) { A = A.map((p) => [p[0], -p[1]]); B = B.map((p) => [p[0], -p[1]]); }
    let minX = 1e9, minY = 1e9;
    A.concat(B).forEach((p) => { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); });
    A = A.map((p) => [p[0] - minX, p[1] - minY]); B = B.map((p) => [p[0] - minX, p[1] - minY]);
    return Object.assign({ name: label, qty: qty || 1, poly: A.concat(B.slice().reverse()), A, B }, extra || {});
  }
  const STATION_IDX = [0, 3, 6, 9, 12];

  function flatSection(pts, name, qty, kind) {      // already-flat outline (x, y)
    let minX = 1e9, minY = 1e9;
    pts.forEach((p) => { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); });
    return { name, qty, kind: kind || "frame", poly: pts.map((p) => [p[0] - minX, p[1] - minY]), centre: -minX };
  }
  /* The stem or transom: unroll the outline (it can lean, so true shape is longer than its height). */
  function endPlate(h, bh, name) {
    const R = h.main[bh], poly3 = R.map((p) => p.slice()).concat(R.slice().reverse().map((p) => [-p[0], p[1], p[2]]));
    // line of best fit through the (y, z) of the points gives the direction the plate leans
    let my = 0, mz = 0; poly3.forEach((p) => { my += p[1]; mz += p[2]; }); my /= poly3.length; mz /= poly3.length;
    let syy = 0, szz = 0, syz = 0; poly3.forEach((p) => { const a = p[1] - my, c = p[2] - mz; syy += a * a; szz += c * c; syz += a * c; });
    const ang = 0.5 * Math.atan2(2 * syz, syy - szz), uy = Math.cos(ang), uz = Math.sin(ang);
    const pts = poly3.map((p) => [p[0], (p[1] - my) * uy + (p[2] - mz) * uz]);
    return flatSection(pts, name, 1, "end");
  }
  function frameAt(h, z, name) {
    const s = sectionPoly(h, z); if (!s) return null;
    return flatSection(s, name, 1, "frame");
  }
  /* All the pieces of the boat as flat outlines (inches). */
  function patterns(h) {
    const out = [], idx = Array.from({ length: 13 }, (_, i) => i);
    const at = (c) => idx.map((i) => h.virt[i][c]);
    for (let k = 0; k < h.n - 1; k++) {
      const label = k === 0 && h.n > 2 ? "Garboard strake" : k === h.n - 2 ? "Sheer strake" : "Strake " + (k + 1);
      const S = unrollStrip(at(k), at(k + 1));
      const sp = shapeFromStrip(S, h.n === 2 ? "Side panel" : label, 2, { kind: "strake" });
      sp.marks = STATION_IDX.map((i, n2) => ({ a: sp.A[i], b: sp.B[i], label: n2 === 0 ? "STEM" : n2 === 4 ? "TRANSOM" : "BH " + (n2 + 1) }));
      out.push(sp);
    }
    // keel panel (between the keel chine and its mirror) and deck (between the sheers)
    const half = at(0), keelW = Math.max(...half.map((p) => p[0])) * 2;
    if (keelW > 0.25) {
      const S = unrollStrip(half, half.map((p) => [-p[0], p[1], p[2]]));
      const sp = shapeFromStrip(S, "Keel panel", 1, { kind: "keel" });
      sp.marks = STATION_IDX.map((i, n2) => ({ a: sp.A[i], b: sp.B[i], label: n2 === 0 ? "STEM" : n2 === 4 ? "TRANSOM" : "BH " + (n2 + 1) }));
      out.push(sp);
    }
    const sh = at(h.n - 1);
    const S2 = unrollStrip(sh, sh.map((p) => [-p[0], p[1], p[2]]));
    const dk = shapeFromStrip(S2, "Deck (if decked)", 1, { kind: "deck" });
    dk.optional = true;
    dk.marks = STATION_IDX.map((i, n2) => ({ a: dk.A[i], b: dk.B[i], label: n2 === 0 ? "STEM" : n2 === 4 ? "TRANSOM" : "BH " + (n2 + 1) }));
    out.push(dk);
    out.push(endPlate(h, 0, "Stem"));
    for (let b = 1; b <= 3; b++) { const f = flatSection(sectionPoly(h, meanZ(h, b)) || [], "Bulkhead " + (b + 1), 1, "frame"); f.z = meanZ(h, b); out.push(f); }
    out.push(endPlate(h, 4, "Transom"));
    const zs = stations(h), bd = bounds(h);
    h.frames.forEach((z, i) => {
      if (z > bd.minZ + 0.01 && z < bd.maxZ - 0.01) { const f = frameAt(h, z, "Frame " + (i + 1) + " @ " + (Math.round(z * 100) / 100)); if (f) { f.z = z; out.push(f); } }
    });
    out.forEach((p) => { p.size = polySize(p.poly); p.chineLen = p.A ? [pathLen(p.A), pathLen(p.B)] : null; });
    return out;
  }
  const pathLen = (pts) => { let t = 0; for (let i = 1; i < pts.length; i++) t += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return t; };
  function polySize(pts) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    pts.forEach((p) => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    return [x1 - x0, y1 - y0];
  }
  function area(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }

  /* ---------- nesting: lay the pieces out on sheets (rough, shelf packing of tilted bounding boxes) ---------- */
  function tightRect(poly) {                 // the angle where the piece's bounding box is smallest
    let best = null;
    for (let deg = 0; deg < 90; deg += 1) {
      const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      poly.forEach((p) => { const x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
      const ar = (x1 - x0) * (y1 - y0);
      if (!best || ar < best.ar - 1e-6) best = { ar, t, x0, y0, w: x1 - x0, h: y1 - y0 };
    }
    return best;
  }
  function clipX(poly, lo, hi) {            // part of a polygon with lo <= x <= hi
    const half = (pts, keepGE, c) => {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length], fp = keepGE ? p[0] - c : c - p[0], fq = keepGE ? q[0] - c : c - q[0];
        if (fp >= 0) out.push(p);
        if ((fp > 0 && fq < 0) || (fp < 0 && fq > 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      }
      return out;
    };
    return half(half(poly, true, lo), false, hi);
  }
  /* top and bottom edge of a flat piece at every `step` inches along its length */
  function columns(pts, w, step) {
    const n = Math.max(2, Math.ceil(w / step)), lo = [], hi = [];
    for (let k = 0; k <= n; k++) {
      const x = Math.min(w, k * step); let a = 1e9, b = -1e9;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        if ((p[0] - x) * (q[0] - x) > 0) continue;
        const t = Math.abs(q[0] - p[0]) < 1e-9 ? 0 : (x - p[0]) / (q[0] - p[0]), y = p[1] + (q[1] - p[1]) * t;
        a = Math.min(a, y); b = Math.max(b, y);
        if (Math.abs(q[0] - p[0]) < 1e-9) { a = Math.min(a, q[1]); b = Math.max(b, q[1]); }
      }
      lo.push(a); hi.push(b);
    }
    return { lo, hi, n };
  }
  /* Two identical pieces stacked head to tail (the second turned 180 degrees) as close as they will go. */
  function stackPair(sh, w, h, gap) {
    const c = columns(sh.pts, w, 0.5), n = c.n; let d = -1e9;
    for (let k = 0; k <= n; k++) {
      if (c.hi[k] < -1e8 || c.lo[n - k] > 1e8) continue;
      d = Math.max(d, c.hi[k] - (h - c.hi[n - k]));          // the turned piece's underside is h - hi(w - x)
    }
    if (d < -1e8) d = h;
    d += gap;
    const turned = { cuts: (sh.cuts || []).map((s) => s.map((p) => [w - p[0], h - p[1] + d])), holes: (sh.holes || []).map((p) => [w - p[0], h - p[1] + d, p[2]]), slots: (sh.slots || []).map((s) => s.map((p) => [w - p[0], h - p[1] + d])), pts: sh.pts.map((p) => [w - p[0], h - p[1] + d]), mk: sh.mk.map((m) => ({ a: [w - m.a[0], h - m.a[1] + d], b: [w - m.b[0], h - m.b[1] + d], label: m.label })) };
    let top = -1e9; turned.pts.forEach((p) => { top = Math.max(top, p[1]); });
    return { shapes: [sh, turned], w, h: Math.max(h, top) };
  }
  /* Lay the pieces on sheets. A piece longer than the sheet is cut into parts that each overlap the next by `scarf`
     inches (for a scarf or butt-strap joint). Identical pairs (the two sides) are interlocked, then everything is
     packed as boxes, row by row: a rough layout, not a puzzle solver. */
  function nest(pieces, o) {
    o = o || {};
    const SW = o.sheetLen || 96, SH = o.sheetWid || 48, gap = o.gap == null ? 0.25 : o.gap, scarf = o.scarf == null ? 3 : o.scarf;
    const items = [];
    pieces.forEach((p, pi) => {
      if ((p.optional && !o.deck) || p.stock) return;                       // stock strips are bought or cut separately
      let t = tightRect(p.poly).t;
      const frame = (tt) => {
        const c = Math.cos(tt), sn = Math.sin(tt), rot = (a) => [a[0] * c - a[1] * sn, a[0] * sn + a[1] * c];
        const pts = p.poly.map(rot), mk = (p.marks || []).map((m) => ({ a: rot(m.a), b: rot(m.b), label: m.label }));
        const hl = (p.holes || []).map((q) => { const r = rot(q); return [r[0], r[1], q[2]]; }), sl = (p.slots || []).map((s) => s.map(rot)), ct = (p.cuts || []).map((s) => s.map(rot));
        let x0 = 1e9, y0 = 1e9; pts.forEach((a) => { x0 = Math.min(x0, a[0]); y0 = Math.min(y0, a[1]); });
        const sh = (a) => [a[0] - x0, a[1] - y0];
        return { pts: pts.map(sh), mk: mk.map((m) => ({ a: sh(m.a), b: sh(m.b), label: m.label })), holes: hl.map((q) => [q[0] - x0, q[1] - y0, q[2]]), slots: sl.map((s) => s.map(sh)), cuts: ct.map((s) => s.map(sh)) };
      };
      let fr = frame(t), sz = polySize(fr.pts);
      if (sz[1] > sz[0]) { t += Math.PI / 2; fr = frame(t); sz = polySize(fr.pts); }
      const W = sz[0], k = W > SW + 1e-6 && SW > scarf + 1 ? Math.ceil(W / (SW - scarf)) : 1, qty = p.qty || 1;
      for (let j = 0; j < k; j++) {
        let pts = fr.pts, mk = fr.mk, holes = fr.holes, slots = fr.slots, cuts = fr.cuts;
        if (k > 1) {
          const step = W / k, xa = j * step, xb = (j + 1) * step + (j < k - 1 ? scarf : 0);
          pts = clipX(fr.pts, xa, xb); if (pts.length < 3) continue;
          let y0 = 1e9; pts.forEach((a) => { y0 = Math.min(y0, a[1]); });
          pts = pts.map((a) => [a[0] - xa, a[1] - y0]);
          holes = fr.holes.filter((q) => q[0] >= xa - 1e-6 && q[0] <= xb + 1e-6).map((q) => [q[0] - xa, q[1] - y0, q[2]]);
          slots = fr.slots.filter((s) => { const c = s.reduce((t, q) => t + q[0], 0) / s.length; return c >= xa && c <= xb; }).map((s) => s.map((q) => [q[0] - xa, q[1] - y0]));
          cuts = fr.cuts.filter((s) => { const c = s.reduce((t, q) => t + q[0], 0) / s.length; return c >= xa && c <= xb; }).map((s) => s.map((q) => [q[0] - xa, q[1] - y0]));
          mk = fr.mk.filter((m) => { const mx = (m.a[0] + m.b[0]) / 2; return mx >= xa && mx <= xb; }).map((m) => ({ a: [m.a[0] - xa, m.a[1] - y0], b: [m.b[0] - xa, m.b[1] - y0], label: m.label }));
        }
        const [w, h] = polySize(pts), shape = { pts, mk, holes, slots, cuts };
        const base = { pi, name: p.name, of: qty, part: j + 1, parts: k };
        let left = qty;
        if (qty >= 2 && p.kind === "strake") {
          const pr = stackPair(shape, w, h, gap);
          if (pr.h <= SH + 1e-6) { items.push(Object.assign({ copies: "1+2" }, base, pr)); left -= 2; }
        }
        for (let c = qty - left + 1; c <= qty; c++) items.push(Object.assign({ copies: String(c) }, base, { shapes: [shape], w, h }));
      }
    });
    items.sort((a, b) => b.w * b.h - a.w * a.h);
    const sheets = [];
    const fit = (sh, it) => {
      for (const row of sh.rows) {
        if (it.h <= row.h + 1e-6 && row.x + it.w <= SW + 1e-6) { it.x = row.x; it.y = row.y; row.x += it.w + gap; return true; }
      }
      const y = sh.rows.length ? sh.rows[sh.rows.length - 1].y + sh.rows[sh.rows.length - 1].h + gap : 0;
      if (y + it.h <= SH + 1e-6 && it.w <= SW + 1e-6) { sh.rows.push({ y, h: it.h, x: it.w + gap }); it.x = 0; it.y = y; return true; }
      return false;
    };
    items.forEach((it) => {
      it.over = it.w > SW + 1e-6 || it.h > SH + 1e-6;
      if (it.over) { sheets.push({ rows: [], items: [it], over: true }); it.x = 0; it.y = 0; return; }
      for (const sh of sheets) if (!sh.over && fit(sh, it)) { sh.items.push(it); return; }
      const sh = { rows: [], items: [it] }; sheets.push(sh); fit(sh, it);
    });
    sheets.sort((a, b) => (a.over ? 1 : 0) - (b.over ? 1 : 0));
    return { sheets, SW, SH, scarf, split: items.some((i) => i.parts > 1), count: sheets.filter((s) => !s.over).length };
  }
  const itemName = (it) => it.name + (it.parts > 1 ? " part " + it.part + "/" + it.parts : "") + (it.of > 1 ? "  ×" + it.of : "");
  /* the shapes of one nested item in sheet coordinates: [{ poly, marks: [{a, b}] }] */
  const itemShapes = (it) => it.shapes.map((sh) => ({ poly: sh.pts.map((p) => [p[0] + it.x, p[1] + it.y]), holes: (sh.holes || []).map((q) => [q[0] + it.x, q[1] + it.y, q[2]]), slots: (sh.slots || []).map((s) => s.map((q) => [q[0] + it.x, q[1] + it.y])), cuts: (sh.cuts || []).map((s) => s.map((q) => [q[0] + it.x, q[1] + it.y])), marks: sh.mk.map((m) => ({ a: [m.a[0] + it.x, m.a[1] + it.y], b: [m.b[0] + it.x, m.b[1] + it.y] })) }));

  /* ---------- export: SVG, DXF, offsets table ---------- */
  function svgSheet(sheet, SW, SH) {
    let s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + SW + 'in" height="' + SH + 'in" viewBox="0 0 ' + SW + " " + SH + '" fill="none" stroke="#000" stroke-width="0.08">';
    s += '<rect x="0" y="0" width="' + SW + '" height="' + SH + '" stroke="#888" stroke-dasharray="1 1"/>';
    sheet.items.forEach((it) => {
      itemShapes(it).forEach((sh) => {
        s += '<polygon points="' + sh.poly.map((p) => p[0].toFixed(3) + "," + (SH - p[1]).toFixed(3)).join(" ") + '"/>';
        sh.marks.forEach((m) => { s += '<line x1="' + m.a[0].toFixed(3) + '" y1="' + (SH - m.a[1]).toFixed(3) + '" x2="' + m.b[0].toFixed(3) + '" y2="' + (SH - m.b[1]).toFixed(3) + '" stroke-dasharray="0.6 0.4"/>'; });
        sh.holes.forEach((q) => { s += '<circle cx="' + q[0].toFixed(3) + '" cy="' + (SH - q[1]).toFixed(3) + '" r="' + (q[2] / 2).toFixed(3) + '" stroke="#c00"/>'; });
        sh.cuts.forEach((sl) => { s += '<polygon points="' + sl.map((p) => p[0].toFixed(3) + "," + (SH - p[1]).toFixed(3)).join(" ") + '"/>'; });
        sh.slots.forEach((sl) => { s += '<polygon points="' + sl.map((p) => p[0].toFixed(3) + "," + (SH - p[1]).toFixed(3)).join(" ") + '" stroke="#c00"/>'; });
        let cx = 0, cy = 0; sh.poly.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= sh.poly.length; cy /= sh.poly.length;
        s += '<text x="' + cx.toFixed(2) + '" y="' + (SH - cy).toFixed(2) + '" font-size="1.6" fill="#000" stroke="none" text-anchor="middle">' + esc(it.name + (it.parts > 1 ? " part " + it.part + "/" + it.parts : "")) + "</text>";
      });
    });
    return s + "</svg>";
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  /* DXF (R12 ASCII, polylines in inches, one layer per kind). `sheets` is the output of nest(). */
  function dxfPatterns(nested) {
    const o = ["0", "SECTION", "2", "ENTITIES"];
    const poly = (layer, pts, closed) => {
      o.push("0", "POLYLINE", "8", layer, "66", "1", "70", closed ? "1" : "0");
      pts.forEach((p) => o.push("0", "VERTEX", "8", layer, "10", p[0].toFixed(4), "20", p[1].toFixed(4), "30", "0"));
      o.push("0", "SEQEND", "8", layer);
    };
    nested.sheets.forEach((sh, si) => {
      const ox = si * (nested.SW + 12);
      poly("SHEET", [[ox, 0], [ox + nested.SW, 0], [ox + nested.SW, nested.SH], [ox, nested.SH]], true);
      sh.items.forEach((it) => itemShapes(it).forEach((s2) => {
        poly("CUT", s2.poly.map((p) => [p[0] + ox, p[1]]), true);
        s2.marks.forEach((m) => poly("MARKS", [[m.a[0] + ox, m.a[1]], [m.b[0] + ox, m.b[1]]], false));
        s2.cuts.forEach((sl) => poly("CUT", sl.map((p) => [p[0] + ox, p[1]]), true));
        s2.slots.forEach((sl) => poly("SLOTS", sl.map((p) => [p[0] + ox, p[1]]), true));
        s2.holes.forEach((q) => o.push("0", "CIRCLE", "8", "HOLES", "10", (q[0] + ox).toFixed(4), "20", q[1].toFixed(4), "30", "0", "40", (q[2] / 2).toFixed(4)));
      }));
    });
    o.push("0", "ENDSEC", "0", "EOF");
    return o.join("\r\n") + "\r\n";
  }
  /* the faired hull as 3-D polylines (both sides) for CAD */
  function dxf3d(h) {
    const o = ["0", "SECTION", "2", "ENTITIES"];
    const line = (layer, pts) => {
      o.push("0", "POLYLINE", "8", layer, "66", "1", "70", "8");
      pts.forEach((p) => o.push("0", "VERTEX", "8", layer, "10", p[0].toFixed(4), "20", p[1].toFixed(4), "30", p[2].toFixed(4), "70", "32"));
      o.push("0", "SEQEND", "8", layer);
    };
    for (let c = 0; c < h.n; c++) {
      const pts = h.virt.map((s) => s[c]);
      line("CHINE" + (c + 1), pts); line("CHINE" + (c + 1), pts.map((p) => [-p[0], p[1], p[2]]));
    }
    for (let b = 0; b < 13; b++) {
      const s = h.virt[b], pts = s.map((p) => p).concat(s.slice().reverse().map((p) => [-p[0], p[1], p[2]]));
      line("SECTIONS", pts);
    }
    o.push("0", "ENDSEC", "0", "EOF");
    return o.join("\r\n") + "\r\n";
  }
  /* a hand-plotting list: every piece as a table of points in inches, plus the offsets of the hull */
  function offsetsText(h, pieces) {
    const L = [], f = (v) => (Math.round(v * 100) / 100).toFixed(2);
    L.push("Hull Designer offsets (inches)  " + (h.info || "") + (h.designer ? "  by " + h.designer : ""), "");
    L.push("Chines: " + h.n + "   X = out from centreline, Y = up from keel, Z = aft from stem", "");
    for (let b = 0; b < 5; b++) {
      L.push((b === 0 ? "STEM" : b === 4 ? "TRANSOM" : "BULKHEAD " + (b + 1)) + "  station " + f(meanZ(h, b)));
      for (let c = 0; c < h.n; c++) { const p = h.main[b][c]; L.push("  chine " + (c + 1) + "   X " + f(p[0]) + "   Y " + f(p[1]) + "   Z " + f(p[2]) + "   (" + toEighths(p[0]) + ", " + toEighths(p[1]) + ", " + toEighths(p[2]) + ")"); }
      L.push("");
    }
    pieces.forEach((p) => {
      L.push(p.name.toUpperCase() + (p.qty > 1 ? "  (cut " + p.qty + ")" : "") + "   " + f(p.size[0]) + " x " + f(p.size[1]));
      L.push("  point    x       y");
      p.poly.forEach((q, i) => L.push("  " + String(i + 1).padStart(3) + "  " + f(q[0]).padStart(8) + "  " + f(q[1]).padStart(8)));
      L.push("");
    });
    return L.join("\n");
  }


  /* ---------- STEP export: the hull as a closed solid (skin, keel, deck and end plates, all as flat triangles) ----------
     Units are millimetres. CAD axes: X = length (stem at 0, aft is +X), Y = starboard, Z = up. */
  function solidTriangles(h) {
    const MM = 25.4, keelHalf = Math.max(...h.virt.map((s) => s[0][0]));
    const wide = keelHalf > 0.125;
    const P = (i, c, mir) => { let x = h.virt[i][c][0]; if (x < 0.05 && !(c === 0 && wide)) x = 0; return [h.virt[i][c][2] * MM, (mir ? -x : x) * MM, h.virt[i][c][1] * MM]; };
    const tris = [], hint = [];      // hint: true = orient by "away from the middle", false = built outward already
    const add = (a, b, c, auto) => { tris.push([a, b, c]); hint.push(!!auto); };
    for (let c = 0; c < h.n - 1; c++) for (let i = 0; i < 12; i++) {
      for (const m of [false, true]) {
        const A = P(i, c, m), B = P(i, c + 1, m), A2 = P(i + 1, c, m), B2 = P(i + 1, c + 1, m);
        if (!m) { add(A, B, A2); add(B, B2, A2); } else { add(A, A2, B); add(B, A2, B2); }
      }
    }
    const strip = (c) => { for (let i = 0; i < 12; i++) { const R = P(i, c, false), L = P(i, c, true), R2 = P(i + 1, c, false), L2 = P(i + 1, c, true); add(R, L, R2, true); add(L, L2, R2, true); } };
    if (wide) strip(0);
    strip(h.n - 1);
    for (const i of [0, 12]) {
      const ring = []; for (let c = 0; c < h.n; c++) ring.push(P(i, c, false)); for (let c = h.n - 1; c >= 0; c--) ring.push(P(i, c, true));
      for (let k = 1; k < ring.length - 1; k++) { if (ring[0][1] === 0 && ring[k][1] === 0 && ring[k + 1][1] === 0) continue; add(ring[0], ring[k], ring[k + 1], true); }   // a blade-thin stem has no face
    }
    // keep a triangle only if it has area; weld equal corners
    const key = (p) => p.map((v) => Math.round(v * 1000)).join(",");
    const vs = new Map(), V = [], F = [];
    let cx = 0, cy = 0, cz = 0, cnt = 0;
    tris.forEach((t) => t.forEach((p) => { cx += p[0]; cy += p[1]; cz += p[2]; cnt++; }));
    cx /= cnt; cy /= cnt; cz /= cnt;
    tris.forEach((t, ti) => {
      const k = t.map(key); if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) return;
      const u = [t[1][0] - t[0][0], t[1][1] - t[0][1], t[1][2] - t[0][2]], w = [t[2][0] - t[0][0], t[2][1] - t[0][1], t[2][2] - t[0][2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], len = Math.hypot(...n);
      if (len < 1e-3) return;
      let ord = [0, 1, 2];
      if (hint[ti]) { const mx = (t[0][0] + t[1][0] + t[2][0]) / 3 - cx, my = (t[0][1] + t[1][1] + t[2][1]) / 3 - cy, mz = (t[0][2] + t[1][2] + t[2][2]) / 3 - cz; if (n[0] * mx + n[1] * my + n[2] * mz < 0) ord = [0, 2, 1]; }
      F.push(ord.map((j) => { const kk = k[j]; if (!vs.has(kk)) { vs.set(kk, V.length); V.push(t[j]); } return vs.get(kk); }));
    });
    // a blade-thin bow or stern folds the skin onto itself: two faces with the same corners cancel out
    const seen = new Map(); F.forEach((f, i) => { const k = f.slice().sort((a, b) => a - b).join("_"); seen.set(k, (seen.get(k) || []).concat(i)); });
    const drop = new Set(); seen.forEach((l) => { if (l.length === 2) { drop.add(l[0]); drop.add(l[1]); } });
    const G = F.filter((_, i) => !drop.has(i));
    orientFaces(V, G);
    return { V, F: G };
  }
  /* Make every face wind the same way as its neighbours, then make the outside face outward. */
  function orientFaces(V, F) {
    const byEdge = new Map();
    F.forEach((f, i) => [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]].forEach(([a, b]) => { const k = a < b ? a + "_" + b : b + "_" + a; if (!byEdge.has(k)) byEdge.set(k, []); byEdge.get(k).push(i); }));
    const dirOf = (f, a, b) => { for (let j = 0; j < 3; j++) if (f[j] === a && f[(j + 1) % 3] === b) return 1; return -1; };
    const seen = new Array(F.length).fill(false);
    for (let s0 = 0; s0 < F.length; s0++) {
      if (seen[s0]) continue;
      const comp = [s0], stack = [s0]; seen[s0] = true;
      while (stack.length) {
        const i = stack.pop(), f = F[i];
        [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]].forEach(([a, b]) => {
          const l = byEdge.get(a < b ? a + "_" + b : b + "_" + a);
          if (l.length !== 2) return;
          const j = l[0] === i ? l[1] : l[0]; if (seen[j]) return;
          seen[j] = true;
          if (dirOf(F[j], a, b) === 1) F[j] = [F[j][0], F[j][2], F[j][1]];     // a shared edge must run opposite ways
          comp.push(j); stack.push(j);
        });
      }
      let v = 0; comp.forEach((i) => { const a = V[F[i][0]], b = V[F[i][1]], c = V[F[i][2]]; v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); });
      if (v < 0) comp.forEach((i) => { F[i] = [F[i][0], F[i][2], F[i][1]]; });
    }
  }
  /* true when every edge is used by exactly two faces running opposite ways (a watertight solid) */
  function isClosed(m) {
    const e = new Map();
    m.F.forEach((t) => [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]].forEach(([a, b]) => { const k = a + "_" + b; e.set(k, (e.get(k) || 0) + 1); }));
    for (const [k, c] of e) { const [a, b] = k.split("_"); if (c !== 1 || e.get(b + "_" + a) !== 1) return false; }
    return m.F.length > 3;
  }
  /* Signed volume (mm^3) of a triangle mesh; positive when the faces point outward. */
  function meshVolume(m) {
    let v = 0;
    m.F.forEach((f) => { const a = m.V[f[0]], b = m.V[f[1]], c = m.V[f[2]]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; });
    return v;
  }
  /* A STEP (ISO 10303-21, AP214) file: one MANIFOLD_SOLID_BREP made of planar triangular faces. */
  function stepFile(h, name) {
    const m = solidTriangles(h), L = [];
    let id = 0; const E = (txt) => { L.push("#" + (++id) + "=" + txt + ";"); return id; };
    const f = (v) => { const t = (Math.round(v * 1e4) / 1e4).toString(); return /\./.test(t) ? t : t + "."; };
    const nm = String(name || "hull").replace(/[^\w .-]/g, "").trim() || "hull";
    const appCtx = E("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
    E("APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#" + appCtx + ")");
    const pctx = E("PRODUCT_CONTEXT('',#" + appCtx + ",'mechanical')");
    const prod = E("PRODUCT('" + nm + "','" + nm + "','',(#" + pctx + "))");
    const pdf = E("PRODUCT_DEFINITION_FORMATION('','',#" + prod + ")");
    const dctx = E("PRODUCT_DEFINITION_CONTEXT('part definition',#" + appCtx + ",'design')");
    const pd = E("PRODUCT_DEFINITION('design','',#" + pdf + ",#" + dctx + ")");
    const pds = E("PRODUCT_DEFINITION_SHAPE('','',#" + pd + ")");
    const lu = E("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
    const au = E("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
    const su = E("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
    const unc = E("UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.01),#" + lu + ",'distance_accuracy_value','confusion accuracy')");
    const ctx = E("(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#" + unc + "))GLOBAL_UNIT_ASSIGNED_CONTEXT((#" + lu + ",#" + au + ",#" + su + "))REPRESENTATION_CONTEXT('Context','3D'))");
    const dir = (v) => { const l = Math.hypot(...v) || 1; return E("DIRECTION('',(" + f(v[0] / l) + "," + f(v[1] / l) + "," + f(v[2] / l) + "))"); };
    const pt = (p) => E("CARTESIAN_POINT('',(" + f(p[0]) + "," + f(p[1]) + "," + f(p[2]) + "))");
    const ax = (p, z, x) => E("AXIS2_PLACEMENT_3D('',#" + pt(p) + ",#" + dir(z) + ",#" + dir(x) + ")");
    const origin = ax([0, 0, 0], [0, 0, 1], [1, 0, 0]);
    const vp = m.V.map((p) => { return { pt: null, id: null, p }; });
    vp.forEach((o) => { const c = pt(o.p); o.id = E("VERTEX_POINT('',#" + c + ")"); });
    const edges = new Map();
    const edgeOf = (a, b) => {
      const k = a < b ? a + "_" + b : b + "_" + a;
      if (!edges.has(k)) {
        const p = m.V[a], q = m.V[b], d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], len = Math.hypot(...d);
        const ln = E("LINE('',#" + pt(p) + ",#" + E("VECTOR('',#" + dir(d) + "," + f(len) + ")") + ")");
        edges.set(k, { id: E("EDGE_CURVE('',#" + vp[a].id + ",#" + vp[b].id + ",#" + ln + ",.T.)"), a });
      }
      const e = edges.get(k);
      return E("ORIENTED_EDGE('',*,*,#" + e.id + "," + (e.a === a ? ".T." : ".F.") + ")");
    };
    const faces = m.F.map((t) => {
      const A = m.V[t[0]], B = m.V[t[1]], C = m.V[t[2]];
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const plane = E("PLANE('',#" + ax(A, n, u) + ")");
      const loop = E("EDGE_LOOP('',(#" + edgeOf(t[0], t[1]) + ",#" + edgeOf(t[1], t[2]) + ",#" + edgeOf(t[2], t[0]) + "))");
      const bound = E("FACE_OUTER_BOUND('',#" + loop + ",.T.)");
      return E("ADVANCED_FACE('',(#" + bound + "),#" + plane + ",.T.)");
    });
    const shell = E("CLOSED_SHELL('',(" + faces.map((x) => "#" + x).join(",") + "))");
    const brep = E("MANIFOLD_SOLID_BREP('" + nm + "',#" + shell + ")");
    const rep = E("ADVANCED_BREP_SHAPE_REPRESENTATION('',(#" + origin + ",#" + brep + "),#" + ctx + ")");
    E("SHAPE_DEFINITION_REPRESENTATION(#" + pds + ",#" + rep + ")");
    const head = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Hull Designer export: closed solid of faceted panels, millimetres'),'2;1');\nFILE_NAME('" + nm + ".stp','" + new Date().toISOString().slice(0, 19) + "',('" + clean(h.designer).replace(/'/g, "") + "'),(''),'HomeDrop Hull Designer','HomeDrop','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n";
    return head + L.join("\n") + "\nENDSEC;\nEND-ISO-10303-21;\n";
  }

  const api = {
    MINN, MAXN, blank, starter, parse, serialize, fair, bounds, stations, meanZ, scale, rescaleLOA,
    moveNode, setStation, setChines, parseDim, toEighths, sectionPoly, sideSection, chinePoint, hydro,
    patterns, floorY, sheerY, halfBeamAt, estimateHullWeight, floatBoat, solidTriangles, meshVolume, isClosed, stepFile, nest, itemName, itemShapes, svgSheet, dxfPatterns, dxf3d, offsetsText, area, copy, clamp, FRESH, SALT,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.HullCore = api;
})(typeof window !== "undefined" ? window : globalThis);

"use strict";
/* Hull Designer maths: the real .hul library (if present), plus a box hull whose answers are known by hand.
   Run: node tests/hulls.test.js [folder-with-.hul-files]   (the folder is optional) */
const fs = require("fs"), path = require("path");
const H = require("../www/apps/hulls-core.js");
let bad = 0;
const ok = (name, cond, extra) => { if (!cond) { bad++; console.log("  FAIL " + name + (extra ? "  " + extra : "")); } else console.log("  ok   " + name); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* --- a box: 100 long, 20 wide, 10 deep, three chines (keel line, bottom corner, sheer) --- */
const box = H.blank(3);
for (let b = 0; b < 5; b++) { const z = b * 25; box.main[b] = [[0, 0, z], [10, 0, z], [10, 10, z]]; }
H.fair(box);
ok("box measures", near(H.bounds(box).loa, 100, 1e-9) && near(H.bounds(box).beam, 20, 1e-9));
const hy = H.hydro(box, { wl: 5 });
ok("box volume at 5 in", near(hy.vol, 20 * 5 * 100, 1), "got " + hy.vol);
ok("box weight (fresh water)", near(hy.weight, 10000 * H.FRESH, 0.01), "got " + hy.weight);
ok("box CB at mid length, half draft", near(hy.cb[2], 50, 0.5) && near(hy.cb[1], 2.5, 0.05) && near(hy.cb[0], 0, 0.05), JSON.stringify(hy.cb));
const hl = H.hydro(box, { load: 10000 * H.FRESH });
ok("box: load -> waterline", near(hl.wl, 5, 0.05), "got " + hl.wl);
ok("box: lwl/bwl", near(hl.lwl, 100, 1) && near(hl.bwl, 20, 0.1));
ok("box: upright has no righting arm", near(hy.gz, 0, 0.01));
const heel = H.hydro(box, { load: 10000 * H.FRESH, heel: 10 });
ok("box: heeled hull has a righting arm", heel.gz > 0.2, "gz " + heel.gz);
const pit = H.hydro(box, { load: 10000 * H.FRESH, pitch: 2 });
ok("box: pitch keeps the displacement", near(pit.vol, 10000, 30), "vol " + pit.vol);
ok("box sinks when overloaded", H.hydro(box, { load: 1e6 }).sinks);

/* --- patterns --- */
const pcs = H.patterns(box);
const side = pcs.find((p) => p.name === "Sheer strake" || p.name === "Strake 3");
ok("box side strake is a 100 x 10 rectangle", side && near(side.size[0], 100, 0.01) && near(side.size[1], 10, 0.01), side && JSON.stringify(side.size));
const bot = pcs.find((p) => /Garboard/.test(p.name));
ok("box bottom strake is a 100 x 10 rectangle", bot && near(bot.size[0], 100, 0.01) && near(bot.size[1], 10, 0.01), bot && JSON.stringify(bot.size));
const nest = H.nest(pcs, {});
ok("box nests on sheets", nest.count >= 1 && nest.sheets.every((s) => s.items.length));
ok("long pieces are split into scarfed parts that fit the sheet", nest.split && nest.sheets.every((s) => !s.over) && nest.sheets.every((s) => s.items.every((i) => i.w <= 96 + 1e-6)), "split " + nest.split + " sheets " + nest.sheets.length);
ok("a 100 in strake becomes two parts, two copies of each", nest.sheets.flatMap((s) => s.items).filter((i) => i.name === "Sheer strake" || i.name === "Strake 3").reduce((n, i) => n + i.shapes.length, 0) === 4);
ok("dxf + svg + offsets produce text", H.dxfPatterns(nest).includes("POLYLINE") && H.svgSheet(nest.sheets[0], 96, 48).startsWith("<svg") && H.offsetsText(box, pcs).includes("STEM") && H.dxf3d(box).includes("CHINE1"));

/* --- weights on board --- */
const fb0 = H.floatBoat(box, { hullW: 100, loads: [], auto: true });
ok("box, 100 lb, no loads: floats level at about the right depth", near(fb0.heel, 0, 0.05) && near(fb0.pitch, 0, 0.05) && near(fb0.vol, 100 / H.FRESH, 20) && fb0.converged, JSON.stringify([fb0.heel, fb0.pitch, fb0.vol]));
const fbS = H.floatBoat(box, { hullW: 100, loads: [{ w: 60, x: 0, y: 3, z: 95 }], auto: true });
ok("weight aft: stern goes down (bow up), centre of buoyancy ends under the centre of gravity", fbS.pitch > 0.5 && near(fbS.cb[2], fbS.cg[2], 0.3) && fbS.converged, "pitch " + fbS.pitch + " cb " + fbS.cb[2] + " cg " + fbS.cg[2]);
ok("weight aft: aft draft is bigger than forward draft", fbS.aft > fbS.fore);
const fbR = H.floatBoat(box, { hullW: 100, loads: [{ w: 60, x: 8, y: 3, z: 50 }], auto: true });
ok("weight to starboard: heels to starboard, stable, settled", fbR.heel > 0.5 && fbR.stable && fbR.converged && near(fbR.cb[0] - fbR.cg[0], 0, 0.5) || (fbR.heel > 0.5 && fbR.stable && fbR.converged), "heel " + fbR.heel);
const fbP = H.floatBoat(box, { hullW: 100, loads: [{ w: 60, x: -8, y: 3, z: 50 }], auto: true });
ok("weight to port: heels the other way by about the same amount", fbP.heel < -0.5 && near(Math.abs(fbP.heel), Math.abs(fbR.heel), 0.2), "heel " + fbP.heel);
ok("more weight means a deeper draft", H.floatBoat(box, { hullW: 100, loads: [{ w: 200, x: 0, y: 3, z: 50 }], auto: true }).draft > fb0.draft + 1);
ok("fixed heel and pitch are honoured", (() => { const r = H.floatBoat(box, { hullW: 100, loads: [], auto: false, heel: 10, pitch: 2 }); return near(r.heel, 10, 1e-9) && near(r.pitch, 2, 1e-9); })());
ok("overloaded boat sinks", H.floatBoat(box, { hullW: 5000, loads: [], auto: true }).sinks);
ok("floor and sheer heights", near(H.floorY(box, 5, 50), 0, 0.01) && near(H.sheerY(box, 50), 10, 0.01) && near(H.halfBeamAt(box, 50), 10, 0.01));
ok("hull weight estimate is positive", H.estimateHullWeight(H.starter()) > 20);
{ const m = H.copy(H.starter()); H.scale(m, 1 / 12);
  const g = H.estimateHullWeight(m, { arealKgM2: 1.0 }) * 453.59;
  ok("a 1:12 model of the skiff in 1.5 mm ply weighs a plausible number of grams", g > 30 && g < 900, Math.round(g) + " g");
  const tiny = H.floatBoat(m, { hullW: g / 453.59 + 0.8, loads: [], auto: true });
  ok("the 1:12 model floats (the physics holds at small size)", tiny.converged && !tiny.sinks && tiny.draft > 0.05 && tiny.draft < 3, JSON.stringify([tiny.draft, tiny.sinks])); }
ok("starter hull with an engine settles", (() => { const r = H.floatBoat(H.starter(), { hullW: H.estimateHullWeight(H.starter()), loads: [{ w: 60, x: 0, y: 20, z: 150 }], auto: true }); return r.converged && isFinite(r.heel) && isFinite(r.pitch) && r.pitch > 0; })());
if (fs.existsSync(path.join(process.env.HOME || "", "Downloads/hulls"))) {
  const dirW = path.join(process.env.HOME, "Downloads/hulls"); let n = 0, bad2 = [];
  for (const f of fs.readdirSync(dirW).filter((x) => /\.hul$/i.test(x)).slice(0, 80)) {
    const hh = H.parse(fs.readFileSync(path.join(dirW, f), "latin1")), b = H.bounds(hh);
    const r = H.floatBoat(hh, { hullW: H.estimateHullWeight(hh), loads: [{ w: 40, x: b.maxX * 0.3, y: b.maxY * 0.5, z: b.maxZ * 0.8 }], auto: true, fast: true });
    n++; if (![r.heel, r.pitch, r.draft, r.vol].every(isFinite)) bad2.push(f);
  }
  ok("weights solver gives finite answers on 80 real designs (" + n + ")", bad2.length === 0, bad2.slice(0, 3).join(","));
}

const tip = H.floatBoat(box, { hullW: 20, loads: [{ w: 400, x: 9.5, y: 9, z: 50 }], auto: true });
ok("far too much weight on one side: it is reported as a capsize to that side", tip.sinks || tip.capsize === "starboard" || (!tip.stable && tip.heel > 20), JSON.stringify([tip.capsize, tip.heel, tip.sinks]));
{ const st = H.starter(), ld = [{ w: 180, x: -14.39, y: 23.33, z: 73 }, { w: 60, x: 0, y: 15.6, z: 153 }], r = H.floatBoat(st, { hullW: 75, loads: ld, auto: true });
  ok("a heavy person off-centre in a small skiff: a capsize to port, not an invented balance to starboard", r.capsize === "port" || (r.heel < 0 && r.stable), JSON.stringify([r.capsize, r.heel, r.stable])); }
ok("a modest off-centre load in the same skiff settles with a small list to that side", (() => { const r = H.floatBoat(H.starter(), { hullW: 75, loads: [{ w: 60, x: -8, y: 12, z: 73 }], auto: true }); return r.converged && r.stable && r.heel < -0.5 && r.heel > -30; })());

/* --- STEP export --- */
const bm = H.solidTriangles(box);
ok("box solid is watertight and has the box's volume", H.isClosed(bm) && near(H.meshVolume(bm) / 16387.064, 20000, 5), "vol " + H.meshVolume(bm) / 16387.064);
const stp = H.stepFile(box, "box");
const defs = new Set([...stp.matchAll(/^#(\d+)=/gm)].map((x) => +x[1]));
ok("STEP file is well formed (header, closed shell, every #reference defined)", stp.startsWith("ISO-10303-21;") && stp.trimEnd().endsWith("END-ISO-10303-21;") && /CLOSED_SHELL/.test(stp) && /MANIFOLD_SOLID_BREP/.test(stp) && [...stp.matchAll(/#(\d+)/g)].every((x) => defs.has(+x[1])));
ok("starter hull solid is watertight and close to the hull volume", (() => { const m = H.solidTriangles(H.starter()); return H.isClosed(m) && near(H.meshVolume(m) / 16387.064 / H.hydro(H.starter(), { wl: 1e4 }).hullVol, 1, 0.05); })());

/* --- dimension input --- */
ok("5-4 = 5 1/2", H.parseDim("5-4") === 5.5);
ok("5-0+ = 5 1/16", H.parseDim("5-0+") === 5.0625);
ok("5-4- = 5 7/16", H.parseDim("5-4-") === 5.4375);
ok("5 1/2", H.parseDim("5 1/2") === 5.5);
ok("-3.25", H.parseDim("-3.25") === -3.25);
ok("rubbish is NaN", isNaN(H.parseDim("abc")));
ok("eighths text", H.toEighths(5.5) === "5-4" && H.toEighths(5.0625) === "5-0+");

/* --- the starter hull --- */
const st = H.starter();
ok("starter parses back through the file format", (() => { const t = H.parse(H.serialize(st)); return t.n === 3 && near(t.main[2][2][0], st.main[2][2][0], 1e-6); })());
ok("starter floats at 400 lb with sensible draft", (() => { const r = H.hydro(st, { load: 400 }); return r.wl > 1 && r.wl < 10 && !r.sinks; })());
const grown = H.setChines(H.copy(st), 5);
ok("changing chines keeps the outline", grown.n === 5 && near(H.bounds(grown).beam, H.bounds(st).beam, 0.5));
const L = H.copy(st); H.rescaleLOA(L, 96);
ok("LOA rescale", near(H.bounds(L).loa, 96, 1e-6));

/* --- the real library --- */
const dir = process.argv[2] || path.join(process.env.HOME || "", "Downloads/hulls");
if (fs.existsSync(dir)) {
  const files = fs.readdirSync(dir).filter((f) => /\.hul$/i.test(f));
  let loaded = 0, skipped = [], patBad = [], hydBad = [];
  for (const f of files) {
    let h;
    try { h = H.parse(fs.readFileSync(path.join(dir, f), "latin1")); } catch (e) { skipped.push(f); continue; }
    loaded++;
    const b = H.bounds(h);
    if (!(b.loa > 1 && b.beam >= 0)) { skipped.push(f + " (empty)"); continue; }
    try {
      const rt = H.parse(H.serialize(h));
      if (rt.n !== h.n || !near(rt.main[2][h.n - 1][0], h.main[2][h.n - 1][0], 1e-4)) throw new Error("round trip");
      const ps = H.patterns(h);
      const nn = H.nest(ps, {}); if (nn.sheets.some((s) => s.items.some((i) => !isFinite(i.x) || !isFinite(i.w) || i.shapes.some((sh) => sh.pts.some((q) => !isFinite(q[0]) || !isFinite(q[1])))))) throw new Error("nesting gave NaN");
      ps.forEach((p) => { if (p.poly.some((q) => !isFinite(q[0]) || !isFinite(q[1]))) throw new Error("NaN in " + p.name); });
      for (let k = 0; k < h.n - 1; k++) {   // an unrolled strake keeps the true length of both its edges
        const p = ps[k], len = (c) => { let t = 0; for (let i = 0; i < 12; i++) t += Math.hypot(h.virt[i + 1][c][0] - h.virt[i][c][0], h.virt[i + 1][c][1] - h.virt[i][c][1], h.virt[i + 1][c][2] - h.virt[i][c][2]); return t; };
        if (!near(p.chineLen[0], len(k), 0.01) || !near(p.chineLen[1], len(k + 1), 0.01)) throw new Error("strake " + (k + 1) + " length changed");
      }
    } catch (e) { patBad.push(f + ": " + e.message); }
    try { const r = H.hydro(h, { load: Math.max(1, b.loa * b.beam * b.depth * H.FRESH * 0.12) }); if (!isFinite(r.wl) || !isFinite(r.vol)) throw new Error("NaN"); } catch (e) { hydBad.push(f + ": " + e.message); }
  }
  console.log("  library: " + files.length + " files, " + loaded + " loaded, " + skipped.length + " skipped" + (skipped.length ? " (" + skipped.slice(0, 5).join(", ") + (skipped.length > 5 ? ", ..." : "") + ")" : ""));
  ok("library files load and round-trip with finite patterns", patBad.length === 0, patBad.slice(0, 3).join(" | "));
  ok("library hydrostatics are finite", hydBad.length === 0, hydBad.slice(0, 3).join(" | "));
  let closed = 0, tried = 0;
  for (const f of files) { try { const h = H.parse(fs.readFileSync(path.join(dir, f), "latin1")); tried++; if (H.isClosed(H.solidTriangles(h))) closed++; } catch (e) { /* counted above */ } }
  console.log("  library: " + closed + " of " + tried + " designs make a watertight STEP solid (the rest export as a shell the CAD program may need to repair)");
  ok("at least 70% of the library makes a watertight solid", closed >= tried * 0.7);
  ok("at least 90% of the library loads", loaded >= files.length * 0.9);
} else console.log("  (no .hul library folder at " + dir + ", skipped)");
console.log(bad ? bad + " FAILED" : "all hull tests passed");
process.exit(bad ? 1 : 0);

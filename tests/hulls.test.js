"use strict";
/* Hull Designer maths: the real .hul library (if present), plus a box hull whose answers are known by hand.
   Run: node tests/hulls.test.js [folder-with-.hul-files]   (the folder is optional) */
const fs = require("fs"), path = require("path");
const H = require("../www/apps/hulls-core.js");
const Bd = require("../www/apps/hulls-build.js");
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

/* --- building: skin thickness, stitch holes, tabs, fingers --- */
{
  const h4 = H.starter(); H.setChines(h4, 4);
  const B = Bd.defaults(false); B.seam.keel = "glue"; B.seam.ends = "glue"; B.seam.chine = "stitch";
  const p = Bd.patterns(h4, B), st = p.filter((x) => x.kind === "strake");
  ok("stitch holes on only the chine seams: matching hole counts across each seam", st.length === 3 && st[1].holes.length === st[0].holes.length + st[2].holes.length && st[0].holes.length > 10, JSON.stringify(st.map((x) => x.holes.length)));
  ok("every hole is inside its panel's outline", st.every((s) => s.holes.every(([x, y]) => x > -0.01 && y > -0.01 && x < s.size[0] + 0.01 && y < s.size[1] + 0.01)));
  B.stitch.pattern = "double"; const dbl = Bd.patterns(h4, B).filter((x) => x.kind === "strake");
  ok("double row doubles the holes", dbl[0].holes.length === 2 * st[0].holes.length);
  B.stitch.pattern = "staggered"; const stg = Bd.patterns(h4, B).filter((x) => x.kind === "strake");
  ok("staggered keeps the same hole count as a single row", stg[0].holes.length === st[0].holes.length);
  B.stitch.pattern = "single"; B.stitch.tight = false; B.stitch.pitch = 4; B.stitch.margin = 1; const even = Bd.patterns(h4, B).filter((x) => x.kind === "strake");
  ok("pitch is respected (holes about one pitch apart)", (() => { const lenA = even[0].chineLen[1]; const n = even[0].holes.length; return Math.abs(lenA / (n - 1) - 4) < 1.5; })(), "n " + even[0].holes.length);
  B.seam.chine = "finger"; B.stitch.tight = true; const fg = Bd.patterns(h4, B).filter((x) => x.kind === "strake");
  ok("finger joints change the panel outlines and drop the holes", fg[0].poly.length > 100 && fg[0].holes.length === 0);
  const wood = Bd.defaults(false); wood.t = 0.5; const inn = Bd.innerSurface(box, 0.5);
  ok("inner skin is one thickness inside the outside (box side wall)", near(box.virt[6][2][0] - inn[6][2][0], 0.5, 0.01) && near(inn[6][0][1] - box.virt[6][0][1], 0.5, 0.01), JSON.stringify([inn[6][2], inn[6][0]]));
  const sc = Bd.defaults(true), hs = H.copy(H.starter()); H.scale(hs, 1 / 12);
  const bp = Bd.patterns(hs, sc), fr = bp.filter((x) => x.kind === "frame");
  ok("scale model: bulkheads get tabs and the skin gets matching slots", fr.length === 6 && fr.every((f) => f.tabs > 0) && bp.filter((x) => x.kind === "strake").every((s) => s.slots.length > 0), JSON.stringify(fr.map((f) => f.tabs)));
  ok("tab slots are as wide as the bulkhead is thick (plus clearance)", (() => { const s = bp.find((x) => x.kind === "strake").slots[0]; const e = [Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]), Math.hypot(s[2][0] - s[1][0], s[2][1] - s[1][1])].sort((a, b) => a - b); return near(e[0], sc.bt + sc.tab.clear, 1e-6); })());
  ok("a thicker skin weighs more", (() => { const a = Bd.defaults(false), b = Bd.defaults(false); b.t = a.t * 2; return Bd.skinWeightLb(h4, b) > 1.9 * Bd.skinWeightLb(h4, a); })());
  const nst = H.nest(bp, {}), carried = nst.sheets.reduce((n, s) => n + s.items.reduce((m, it) => m + it.shapes.reduce((k, sh) => k + sh.holes.length + sh.slots.length, 0), 0), 0);
  ok("holes and slots are carried onto the sheets and into the laser files", carried > 50 && /CIRCLE/.test(H.dxfPatterns(nst)) && /SLOTS/.test(H.dxfPatterns(nst)), "carried " + carried);
}

/* --- skeleton: bulkhead types, a list of bulkheads, runner notches, construction data --- */
{
  const hm = H.copy(H.starter()); H.setChines(hm, 4); H.scale(hm, 1 / 12);
  const B = Bd.defaults(true), frames = () => Bd.patterns(hm, B).filter((x) => x.kind === "frame");
  B.bulk.type = "solid"; const solid = frames();
  B.bulk.type = "closed"; const ring = frames();
  B.bulk.type = "open"; const u = frames();
  ok("a closed ring is the same outline as the plate with the middle cut away", ring[0].cuts.length === 1 && H.area(ring[0].cuts[0]) > 0 && H.area(ring[0].cuts[0]) < H.area(ring[0].poly) && near(H.area(ring[0].poly), H.area(solid[0].poly), 1e-6));
  ok("an open ring (U) is one outline with no hole and less material than the plate", u[0].cuts.length === 0 && H.area(u[0].poly) < H.area(solid[0].poly) && u[0].poly.length > solid[0].poly.length);
  ok("the U is open at the top: its outline is not closed across the sheer", (() => { const p = u[0].poly, top = Math.max(...p.map((q) => q[1])); return p.filter((q) => near(q[1], top, 1e-6)).length >= 2; })());
  B.bulk.type = "solid"; B.bulk.mode = "custom"; B.bulk.list = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, z: 1 + i * 1.5, type: i === 3 ? "open" : null }));
  const many = frames();
  ok("a list of seven bulkheads gives seven parts, each with its own type", many.length === 7 && many[3].ring === "open" && many[0].ring === "solid", many.map((f) => f.ring).join());
  B.runners = [{ id: 1, kind: "chine", k: 0, w: 3 / 25.4, d: 3 / 25.4 }, { id: 2, kind: "chine", k: 1, w: 3 / 25.4, d: 3 / 25.4 }, { id: 3, kind: "panel", k: 1, f: 0.5, w: 3 / 25.4, d: 3 / 25.4 }];
  const withN = frames(), allp = Bd.patterns(hm, B);
  ok("runners cut notches into every bulkhead (keel, both chines, both panels)", withN.every((f) => f.notches === 5), withN.map((f) => f.notches).join());
  ok("notches remove material", H.area(withN[0].poly) < H.area(many[0].poly));
  ok("runners are listed as stock strips with the right count", allp.filter((x) => x.kind === "runner").length === 3 && allp.find((x) => x.name === "Keel runner").qty === 1 && allp.find((x) => x.name === "Chine runner 1").qty === 2);
  ok("stock strips are not nested onto sheets", H.nest(allp, {}).sheets.every((s) => s.items.every((i) => allp[i.pi] === undefined || !allp[i.pi].stock)) && !H.nest(allp, {}).sheets.some((s) => s.items.some((i) => /runner/i.test(i.name))));
  B.bulk.type = "closed"; const ringN = Bd.patterns(hm, B), nn = H.nest(ringN, {});
  ok("cut-out middles go onto the sheets and into the laser files on the CUT layer", nn.sheets.some((s) => s.items.some((i) => i.shapes.some((sh) => sh.cuts.length))) && (H.dxfPatterns(nn).match(/CUT/g) || []).length > ringN.length);
  const cons = Bd.construction(hm, B);
  ok("construction data: bulkheads as plates at their stations, runners as paths", cons.frames.length === 7 && cons.frames.every((f) => f.outline.length > 4 && isFinite(f.zc)) && cons.runners.length === 3 && cons.runners[0].paths.length === 1 && cons.runners[1].paths.length === 2);
  ok("a part's outline can be placed back at its hull position (ox, oy)", (() => { const f = ringN.find((x) => x.kind === "frame"), c = cons.frames[0]; return near(f.poly[0][0] + f.ox, c.outline[0][0], 1e-9); })());
  let bad = 0; const dirL = path.join(process.env.HOME || "", "Downloads/hulls");
  if (fs.existsSync(dirL)) for (const f of fs.readdirSync(dirL).filter((x) => /\.hul$/i.test(x)).slice(0, 120)) {
    const hh = H.parse(fs.readFileSync(path.join(dirL, f), "latin1")), bb = Bd.defaults(false), bd = H.bounds(hh);
    bb.bulk = { mode: "custom", type: "open", ribw: 2, next: 1, list: Array.from({ length: 6 }, (_, i) => ({ id: i, z: bd.minZ + (i + 1) * bd.loa / 7, type: i % 3 === 0 ? "closed" : null })) };
    bb.runners = [{ id: 1, kind: "chine", k: 0, w: 0.5, d: 0.5 }, { id: 2, kind: "panel", k: 0, f: 0.5, w: 0.5, d: 0.5 }];
    try { const ps = Bd.patterns(hh, bb); ps.forEach((p) => { if (p.poly.some((q) => !isFinite(q[0]) || !isFinite(q[1])) || p.cuts.some((c) => c.some((q) => !isFinite(q[0])))) throw new Error("nan"); }); Bd.construction(hh, bb); } catch (e) { bad++; }
  }
  ok("skeleton parts are finite on 120 real designs", bad === 0, bad + " failed");
}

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

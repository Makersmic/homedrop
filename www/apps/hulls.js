"use strict";
/* Hull Designer (an app in HomeDrop's Apps tab): a web version of Gregg Carlson's "Hulls" for hard-chine plywood boats.
   Page code only; the maths is in hulls-core.js. Uses el / load / mutate / toast / err from app.js. */
(function () {
  const HC = window.HullCore;
  const VIEWS = [["section", "Section"], ["profile", "Profile"], ["plan", "Plan"], ["3d", "3D"], ["frame", "Construction"]];
  const is3d = (v) => v === "3d" || v === "frame";                          // both are the rotating 3D drawing
  const HB = HC.build;
  const PAGES = [["data", "Data table"], ["panels", "Panels"], ["sheets", "Sheets"], ["export", "Export"], ["about", "History"]];
  /* The work goes in this order, and each stage only shows the controls it needs. */
  const STAGES = [
    { id: "shape", label: "Shape", views: ["section", "profile", "plan", "3d", "data"], sub: "Draw the hull lines" },
    { id: "build", label: "Build", views: ["3d", "frame", "panels"], sub: "Skin, seams, bulkheads" },
    { id: "float", label: "Float", views: ["plan", "profile", "section", "3d"], sub: "Weights, trim and water" },
    { id: "output", label: "Output", views: ["sheets", "export"], sub: "Cut sheets and files" },
  ];
  const HINT = {
    section: "Looking from behind the boat. Drag a square to move that point sideways and up. Pick a bulkhead above to highlight it.",
    profile: "The side view, bow on the left. Drag a point up or down; the three middle bulkheads stay flat and slide fore and aft as a whole (unless locked).",
    plan: "The view from above, bow on the left. Drag a point across or along; the plan shows both sides of the boat.",
    "3d": "Drag to turn the boat, scroll to zoom. Arrow keys also turn it. Shaded shows the flat panels you will cut.",
    frame: "The cut bulkheads and runners assembled in 3D. Turn the skin off, see through it or show it solid. Drag to turn, scroll to zoom.",
    panels: "Every part flattened to its true shape with its holes, slots, tabs and fingers. Side panels are cut twice (turn one over for the other side). Change a seam or a thickness and this updates.",
    export: "Everything you can take away: the design file, the 3D model, and cutting files for a laser or CNC.",
    sheets: "A rough lay-out of the pieces on plywood sheets (tilted boxes, not tight puzzle-fitting). Long pieces need a splice: they show in red.",
    about: "Who made the original program, and where this version came from.",
    data: "Every point of the five main bulkheads. Type a number, or inches and eighths like 5-4 (5 1/2) or 5-0+ (5 1/16).",
  };
  /* Things you can put on board. boxes: c = [along the boat (z), across (x), up (y)] offset from the object's reference point,
     s = [length, width, height] in inches. mount: "floor" sits on the bottom (lift = seat or stand height), "transom" hangs on the stern. */
  const LOAD_TYPES = {
    outboard: { label: "Outboard", name: "Outboard engine", w: 60, color: "#e8531f", mount: "transom", lift: 0, place: "transom",
      boxes: [{ c: [0, 0, 0], s: [16, 13, 20] }, { c: [2, 0, -22], s: [7, 6, 24] }, { c: [7, 0, -34], s: [9, 2, 9] }],
      icon: '<rect x="9" y="2" width="13" height="9"/><rect x="13" y="11" width="5" height="9"/><path d="M16 20h6M5 4v6M5 7h4"/>' },
    inboard: { label: "Inboard", name: "Inboard engine", w: 280, color: "#b03a2e", mount: "floor", lift: 4, place: "aft",
      boxes: [{ c: [0, 0, 0], s: [34, 22, 24] }, { c: [22, 0, -4], s: [10, 14, 14] }],
      icon: '<rect x="3" y="6" width="18" height="11"/><rect x="21" y="9" width="6" height="6"/><path d="M27 12h4M7 6V3h10v3"/>' },
    tank: { label: "Fuel tank", name: "Fuel tank", w: 60, color: "#3d9a50", mount: "floor", lift: 1, place: "fwd",
      boxes: [{ c: [0, 0, 0], s: [26, 13, 13] }], icon: '<rect x="3" y="7" width="24" height="12" rx="4"/><path d="M20 7V4h4v3M8 12h8"/>' },
    battery: { label: "Battery", name: "Battery", w: 45, color: "#8e44ad", mount: "floor", lift: 1, place: "aft",
      boxes: [{ c: [0, 0, 0], s: [11, 7, 9] }], icon: '<rect x="4" y="8" width="22" height="12"/><path d="M9 8V5h4v3M19 8V5h4v3M8 14h6M20 12v4M18 14h4"/>' },
    person: { label: "Person", name: "Person", w: 180, color: "#d79b00", mount: "floor", lift: 8, place: "centre",
      boxes: [{ c: [0, 0, 0], s: [12, 16, 26] }, { c: [0, 0, 18], s: [9, 9, 9] }], icon: '<circle cx="16" cy="6" r="3.5"/><path d="M9 21c0-6 3-9 7-9s7 3 7 9z"/>' },
    cooler: { label: "Cooler / gear", name: "Cooler / gear", w: 40, color: "#168f7a", mount: "floor", lift: 1, place: "fwd",
      boxes: [{ c: [0, 0, 0], s: [24, 14, 14] }], icon: '<rect x="4" y="9" width="24" height="11"/><path d="M4 13h24M12 9V6h8v3"/>' },
    custom: { label: "Other weight", name: "Weight", w: 25, color: "#6c7a89", mount: "floor", lift: 0, place: "centre",
      boxes: [{ c: [0, 0, 0], s: [12, 12, 8] }], icon: '<path d="M9 8h14l4 12H5z"/><circle cx="16" cy="5" r="2"/>' },
  };
  /* Parts for radio-controlled and scale models. Sizes and masses are real (millimetres, grams), so they do not shrink with the hull. */
  const MM = (v) => v / 25.4, GR = (g) => g / 453.59237;
  const IC = {
    bat: '<rect x="4" y="8" width="22" height="12"/><path d="M9 8V5h4v3M19 8V5h4v3M8 14h6M20 12v4M18 14h4"/>',
    esc: '<rect x="5" y="7" width="20" height="12"/><path d="M10 7v12M15 7v12M20 7v12M25 11h4M25 15h4M5 13H2"/>',
    motor: '<rect x="4" y="6" width="17" height="13" rx="3"/><path d="M21 12h8M9 6V3M16 6V3"/>',
    servo: '<rect x="4" y="8" width="17" height="12"/><circle cx="25" cy="10" r="3"/><path d="M21 10h1M8 8V5"/>',
    rx: '<rect x="4" y="10" width="20" height="10"/><path d="M10 10V3M16 10V5M8 15h8"/>',
  };
  const SCALE_PART = (label, name, g, size, color, icon, group, extra) => Object.assign({
    label, name, w: GR(g), color, mount: "floor", lift: MM(2), place: "centre", abs: true, scale: true, group, icon,
    boxes: [{ c: [0, 0, 0], s: size.map(MM) }],
  }, extra || {});
  const motorBoxes = (len, dia) => [{ c: [0, 0, 0], s: [MM(len), MM(dia), MM(dia)] }, { c: [MM(len / 2 + 9), 0, 0], s: [MM(18), MM(5), MM(5)] }];
  Object.assign(LOAD_TYPES, {
    lipo2s: SCALE_PART("LiPo 2S", "LiPo 2S 2200 mAh", 115, [105, 34, 16], "#8e44ad", IC.bat, "Power"),
    lipo3s: SCALE_PART("LiPo 3S", "LiPo 3S 3000 mAh", 250, [115, 35, 25], "#7d3c98", IC.bat, "Power"),
    lipo4s: SCALE_PART("LiPo 4S", "LiPo 4S 5000 mAh", 520, [140, 48, 34], "#6c3483", IC.bat, "Power"),
    nimh: SCALE_PART("NiMH pack", "NiMH 7.2 V 3000 mAh", 290, [135, 48, 24], "#a569bd", IC.bat, "Power"),
    esc30: SCALE_PART("ESC 30 A", "ESC 30 A", 35, [45, 25, 12], "#c0392b", IC.esc, "Power"),
    esc60: SCALE_PART("ESC 60 A", "Marine ESC 60 A", 85, [65, 35, 25], "#cb4335", IC.esc, "Power"),
    esc120: SCALE_PART("ESC 120 A", "Marine ESC 120 A", 165, [90, 45, 30], "#b03a2e", IC.esc, "Power"),
    motor540: SCALE_PART("Motor 540", "Brushed motor 540", 180, [50, 36, 36], "#34495e", IC.motor, "Power", { place: "aft", boxes: motorBoxes(50, 36) }),
    motor3660: SCALE_PART("Motor 3660", "Brushless motor 3660", 270, [60, 36, 36], "#2c3e50", IC.motor, "Power", { place: "aft", boxes: motorBoxes(60, 36) }),
    motor4274: SCALE_PART("Motor 4274", "Brushless motor 4274", 520, [74, 42, 42], "#1b2631", IC.motor, "Power", { place: "aft", boxes: motorBoxes(74, 42) }),
    servo: SCALE_PART("Servo", "Servo (standard)", 55, [40, 20, 37], "#16a085", IC.servo, "Radio", { place: "aft" }),
    microservo: SCALE_PART("Micro servo", "Micro servo", 9, [23, 12, 24], "#1abc9c", IC.servo, "Radio", { place: "aft" }),
    rx: SCALE_PART("Receiver", "Receiver", 15, [45, 25, 14], "#2980b9", IC.rx, "Radio"),
    ballast: SCALE_PART("Lead ballast", "Lead ballast", 200, [50, 25, 14], "#6c7a89", '<path d="M9 8h14l4 12H5z"/><circle cx="16" cy="5" r="2"/>', "Other", { lift: MM(1) }),
    crew: SCALE_PART("Crew figure", "Crew figure", 45, [25, 25, 60], "#d79b00", '<circle cx="16" cy="6" r="3.5"/><path d="M9 21c0-6 3-9 7-9s7 3 7 9z"/>', "Other"),
    outboardS: SCALE_PART("Outboard", "Scale outboard", 150, [40, 30, 55], "#e8531f", '<rect x="9" y="2" width="13" height="9"/><rect x="13" y="11" width="5" height="9"/><path d="M16 20h6M5 4v6M5 7h4"/>', "Other", {
      mount: "transom", lift: 0, place: "transom", toff: MM(26), tdrop: MM(14),
      boxes: [{ c: [0, 0, 0], s: [MM(40), MM(30), MM(55)] }, { c: [MM(6), 0, -MM(55)], s: [MM(14), MM(12), MM(60)] }, { c: [MM(16), 0, -MM(88)], s: [MM(16), MM(3), MM(26)] }] }),
    partS: SCALE_PART("Other part", "Other part", 50, [30, 30, 20], "#7f8c8d", '<path d="M9 8h14l4 12H5z"/>', "Other"),
  });
    const PLACES = [["centre", "Centre of the boat"], ["bow", "Bow"], ["fwd", "Forward"], ["aft", "Aft"], ["stern", "Stern (inside)"], ["transom", "On the transom"], ["port", "Port side"], ["stbd", "Starboard side"], ["cline", "On the centreline"]];
  const SIDE = ["Stem", "Bulkhead 2", "Bulkhead 3", "Bulkhead 4", "Transom"];
  const CSSV = ["--ink", "--card", "--paper", "--line", "--acc", "--teal", "--mustard", "--sage", "--mute"];

  function mount(root, opts) {
    opts = opts || {};
    const S = {
      h: HC.starter(), name: "Skiff", saveId: null, view: "section", bh: 2, sel: null, units: "dec",
      vp: { section: { z: 1, pu: 0, pv: 0 }, profile: { z: 1, pu: 0, pv: 0 }, plan: { z: 1, pu: 0, pv: 0 } },
      cam: { yaw: 58, pitch: 22, z: 1 }, shaded: true, spin: false, fold: false, build: HB.defaults(false), stage: "shape", lastView: { shape: "section", build: "3d", float: "plan", output: "sheets" }, cons: { skin: "ghost", runners: true, ends: true, labels: true }, scale: { on: false, ratio: 12, proto: 0 }, wunit: "lb", pref: { full: { units: "dec", wunit: "lb" }, scale: { units: "mm", wunit: "g" } }, loads: [], selLoad: null, dragging: false, ang: { heel: 0, pitch: 0 },
      light: { on: false, az: -40, el: 45, bright: 90, amb: 30, shine: 35, warm: true },
      water: { show: true, mode: "load", load: 120, wl: 3, heel: 0, pitch: 0, salt: false, auto: false },
      sheet: { len: 96, wid: 48, deck: false },
      hist: [], pos: -1, opened: [], lib: null, showLib: false, raf: 0,
    };
    const P = {};          // palette read from the theme at draw time
    const q = {};          // element handles

    /* ---------- number display ---------- */
    const DIMF = { mm: 25.4, cm: 2.54, dec: 1, eighths: 1 };               // display units per inch
    const WTF = { lb: 1, oz: 16, kg: 0.45359237, g: 453.59237 };            // per pound
    const metric = () => S.units === "mm" || S.units === "cm";
    const fd = (v) => S.units === "eighths" ? HC.toEighths(v) : S.units === "mm" ? String(Math.round(v * 25.4 * 10) / 10) : S.units === "cm" ? String(Math.round(v * 2.54 * 100) / 100) : String(Math.round(v * 100) / 100);
    const fdp = (v) => S.units === "eighths" ? HC.toEighths(v) : S.units === "mm" ? String(Math.round(v * 25.4 * 100) / 100) : S.units === "cm" ? String(Math.round(v * 2.54 * 1000) / 1000) : String(Math.round(v * 1000) / 1000);   // thicknesses and hole sizes need more digits
    const pd = (t) => { if (S.units === "mm" || S.units === "cm") { const v = parseFloat(t); return isFinite(v) ? v / DIMF[S.units] : NaN; } return HC.parseDim(t); };
    const unitName = () => S.units === "mm" ? "mm" : S.units === "cm" ? "cm" : "in";
    const wLabel = () => S.wunit;
    const wt = (lb) => {
      const v = lb * WTF[S.wunit];
      if (S.wunit === "g") return v >= 1000 ? (v / 1000).toFixed(2) + " kg" : (v < 10 ? v.toFixed(1) : Math.round(v)) + " g";
      if (S.wunit === "oz") return (v < 10 ? v.toFixed(2) : v.toFixed(1)) + " oz";
      if (S.wunit === "kg") return (v < 10 ? v.toFixed(2) : v.toFixed(1)) + " kg";
      return v.toFixed(1) + " lb";
    };
    const vol = (cuIn) => { if (metric()) { const ml = cuIn * 16.387064; return ml < 1500 ? Math.round(ml) + " mL" : (ml / 1000).toFixed(1) + " L"; } return Math.round(cuIn).toLocaleString() + " in³"; };
    const momentTxt = (lb, gzIn) => Math.round(lb * WTF[S.wunit] * gzIn * DIMF[S.units]).toLocaleString() + " " + S.wunit + "·" + unitName();
    const savePrefs = () => { try { localStorage.setItem("hd.hull.prefs", JSON.stringify({ units: S.units, wunit: S.wunit, pref: S.pref })); } catch { /* private mode */ } };

    /* ---------- history + draft ---------- */
    const snap = () => JSON.stringify({ h: S.h, name: S.name, loads: S.loads, hullW: S.water.load, auto: S.water.auto, scale: S.scale, build: S.build });
    function commit() {
      const s = snap();
      if (S.hist[S.pos] === s) return;
      S.hist = S.hist.slice(0, S.pos + 1); S.hist.push(s); if (S.hist.length > 80) S.hist.shift(); S.pos = S.hist.length - 1;
      try { localStorage.setItem("hd.hull.draft", JSON.stringify({ name: S.name, id: S.saveId, text: HC.serialize(S.h), loads: S.loads, hullW: S.water.load, auto: S.water.auto, scale: S.scale, build: S.build })); } catch { /* private mode */ }
      syncUndo();
    }
    /* switch between full-size and scale-model settings (units and the parts shelf follow) */
    function setScaleState(sc) {
      const on = !!sc.on, wasOn = S.scale.on;
      if (on !== S.scale.on) { S.pref[S.scale.on ? "scale" : "full"] = { units: S.units, wunit: S.wunit }; const p = S.pref[on ? "scale" : "full"]; S.units = p.units; S.wunit = p.wunit; }
      S.scale = Object.assign({ on: false, ratio: 12, proto: 0 }, S.scale, sc);
      if (on !== wasOn) {                                                  // untouched build settings follow the mode (1.5 mm ply and 1 mm holes, or 6 mm ply and 3 mm holes)
        if (!S.build.touched) S.build = HB.defaults(on);
        if (!S.sheet.touched) S.sheet = on ? { len: 24, wid: 12, deck: S.sheet.deck } : { len: 96, wid: 48, deck: S.sheet.deck };
      }
    }
    function restore(i) {
      if (i < 0 || i >= S.hist.length) return;
      S.pos = i; const o = JSON.parse(S.hist[i]); S.h = o.h; S.name = o.name; S.sel = null; S.loads = o.loads || []; S.water.load = o.hullW != null ? o.hullW : S.water.load; S.water.auto = !!o.auto; S.selLoad = null; if (o.scale) setScaleState(o.scale); if (o.build) S.build = mergeBuild(o.build); renderPalette(); renderLoads();
      q.name.value = S.name; syncPanel(); redraw(); syncUndo();
    }
    const syncUndo = () => { if (q.undo) { q.undo.disabled = S.pos <= 0; q.redo.disabled = S.pos >= S.hist.length - 1; } };

    /* ---------- loading a design into the editor ---------- */
    function setHull(h, name, id, extra) {
      S.h = h; S.name = name || "Untitled hull"; S.saveId = id || null; S.sel = null;
      S.bh = Math.min(S.bh, 4);
      for (const k of ["section", "profile", "plan"]) S.vp[k] = { z: 1, pu: 0, pv: 0 };
      extra = extra || {}; S.loads = Array.isArray(extra.loads) ? extra.loads : []; S.selLoad = null;
      if (extra.scale) setScaleState(extra.scale);
      if (extra.build) S.build = mergeBuild(extra.build); else if (!S.build.touched) S.build = HB.defaults(S.scale.on);
      S.water.load = extra.hullW != null ? extra.hullW : estimateHull(h); S.water.auto = extra.auto != null ? !!extra.auto : S.loads.length > 0;
      renderPalette(); renderLoads();
      q.name.value = S.name; S.hist = []; S.pos = -1; commit(); syncPanel(); redraw();
    }

    const estimateHull = (h) => HB.skinWeightLb(h, S.build);                // panel area x skin thickness x the material's density

    /* ---------- weights on board ---------- */
    const kScale = () => { const L = HC.bounds(S.h).loa; return L >= 60 && L <= 600 ? 1 : L / 150; };   // object sizes follow the boat's scale
    const loadById = (id) => S.loads.find((l) => l.id === id);
    const kf = (l) => (LOAD_TYPES[l.type].abs ? 1 : kScale());                // real parts keep their real size
    const boxesOf = (l) => { const k = kf(l); return LOAD_TYPES[l.type].boxes.map((b) => ({ c: b.c.map((v) => v * k), s: b.s.map((v) => v * k) })); };
    const lowestOff = (l) => Math.min(...boxesOf(l).map((b) => b.c[2] - b.s[2] / 2));
    const r2 = (v) => Math.round(v * 100) / 100;
    const toffOf = (l) => { const T = LOAD_TYPES[l.type]; return T.toff != null ? T.toff : 7 * kf(l); };
    const transomZ = () => S.h.virt[12][S.h.n - 1][2];
    function autoY(l) {                                                    // how high it sits: on the bottom, on a seat, or on the transom
      const T = LOAD_TYPES[l.type], k = kf(l);
      if (T.mount === "transom") return HC.sheerY(S.h, HC.bounds(S.h).maxZ) - (T.tdrop != null ? T.tdrop : 6 * k);
      return HC.floorY(S.h, l.x, l.z) + T.lift * k - lowestOff(l);
    }
    function clampLoad(l) {                                                // keep a weight inside the boat (an outboard stays on the transom)
      const b = HC.bounds(S.h), T = LOAD_TYPES[l.type];
      if (T.mount === "transom") { l.z = transomZ() + toffOf(l); const hb = HC.halfBeamAt(S.h, b.maxZ) * 0.9; l.x = HC.clamp(l.x, -hb, hb); }
      else { const m = 0.04 * b.loa; l.z = HC.clamp(l.z, b.minZ + m, b.maxZ - m); const hb = HC.halfBeamAt(S.h, l.z) * 0.92; l.x = HC.clamp(l.x, -hb, hb); }
      l.z = r2(l.z); l.x = r2(l.x);
    }
    function placeLoad(l, kind) {
      const b = HC.bounds(S.h), frac = { centre: 0.5, bow: 0.12, fwd: 0.3, aft: 0.7, stern: 0.88 };
      if (kind in frac) { l.z = b.minZ + frac[kind] * b.loa; l.x = 0; }
      else if (kind === "transom") { l.z = transomZ() + toffOf(l); l.x = 0; }
      else if (kind === "port") l.x = -0.6 * HC.halfBeamAt(S.h, l.z);
      else if (kind === "stbd") l.x = 0.6 * HC.halfBeamAt(S.h, l.z);
      else if (kind === "cline") l.x = 0;
      clampLoad(l);
      if (l.ymode !== "manual") l.y = r2(autoY(l));
    }
    function makeLoad(type) {
      const T = LOAD_TYPES[type], l = { id: uid(), type, name: T.name, w: T.w, x: 0, y: 0, z: 0, ymode: "auto" };
      placeLoad(l, T.place); return l;
    }
    function palButton(k, T) {
      const ic = el("span", { class: "hd-ic", style: "color:" + T.color }); ic.innerHTML = '<svg viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">' + T.icon + "</svg>";
      const b = el("button", { type: "button", class: "hd-pb", title: T.name + " (" + wt(T.w) + "). Drag onto the drawing, or tap to add it", "data-t": k }, ic, el("span", {}, T.label));
      b.addEventListener("pointerdown", (e) => startPaletteDrag(k, e));
      b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); addLoad(makeLoad(k)); } });
      return b;
    }
    function renderPalette() {                                              // full-size things, or radio-control parts in scale mode
      if (!q.pal) return;
      const groups = [];
      Object.entries(LOAD_TYPES).filter(([, T]) => !!T.scale === S.scale.on).forEach(([k, T]) => {
        const g = T.group || ""; let G = groups.find((x) => x.g === g); if (!G) { G = { g, items: [] }; groups.push(G); } G.items.push([k, T]);
      });
      q.pal.replaceChildren(...groups.flatMap((G) => [...(G.g ? [el("div", { class: "hd-pgroup" }, G.g)] : []), el("div", { class: "hd-pal" }, ...G.items.map(([k, T]) => palButton(k, T)))]));
    }
    function addLoad(l) {
      clampLoad(l);
      if (l.ymode !== "manual") l.y = r2(autoY(l));
      S.loads.push(l); S.selLoad = l.id; commit(); renderLoads(); redraw();
      toast("Added " + l.name + " (" + wt(l.w) + ")", "Undo", () => restore(S.pos - 1));
    }
    function removeLoad(id) {
      const l = loadById(id); if (!l) return;
      S.loads = S.loads.filter((x) => x.id !== id); if (S.selLoad === id) S.selLoad = null;
      commit(); renderLoads(); redraw(); toast("Removed " + l.name, "Undo", () => restore(S.pos - 1));
    }
    function selectLoad(id) { S.selLoad = id; S.sel = null; q.loadList.querySelectorAll(".hd-load").forEach((d) => d.classList.toggle("sel", d.dataset.id === id)); redraw(); }
    const wIn = (v) => { const x = v * WTF[S.wunit]; return String(x < 10 ? Math.round(x * 100) / 100 : Math.round(x * 10) / 10); };
    const wOut = (t) => { const v = parseFloat(t); return isFinite(v) && v >= 0 ? v / WTF[S.wunit] : NaN; };
    function loadRow(l) {
      const T = LOAD_TYPES[l.type], ins = {};
      const mk = (key, label, onSet, extra) => { const i = numField("l-" + l.id + "-" + key, label, onSet, extra); ins[key] = i; return i; };
      const ic = el("span", { class: "hd-ic", style: "color:" + T.color }); ic.innerHTML = '<svg viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">' + T.icon + "</svg>";
      const name = el("input", { type: "text", class: "hd-lname", maxlength: "30", "aria-label": "Name" }); name.value = l.name; ins.name = name;
      name.onchange = () => { l.name = name.value.trim() || T.name; commit(); redraw(); };
      const where = el("select", { "aria-label": "Place it", onchange: () => { placeLoad(l, where.value); where.value = ""; commit(); syncLoadFields(); redraw(); } },
        el("option", { value: "" }, "Place at…"), ...PLACES.map(([v, t]) => el("option", { value: v }, t)));
      const auto = el("input", { type: "checkbox", id: "hd-l-" + l.id + "-auto", ...(l.ymode !== "manual" ? { checked: "" } : {}) });
      auto.onchange = () => { l.ymode = auto.checked ? "auto" : "manual"; if (auto.checked) l.y = r2(autoY(l)); commit(); syncLoadFields(); redraw(); }; ins.auto = auto;
      const pos = (key, label, k) => field(label, mk(key, label, (i) => { const v = pd(i.value); if (isFinite(v)) { l[k] = v; if (k === "y") { l.ymode = "manual"; } else { clampLoad(l); if (l.ymode !== "manual") l.y = r2(autoY(l)); } commit(); } syncLoadFields(); redraw(); }), "in");
      const row = el("div", { class: "hd-load" + (l.id === S.selLoad ? " sel" : ""), "data-id": l.id, onclick: () => { if (S.selLoad !== l.id) selectLoad(l.id); } },
        el("div", { class: "row hd-lhead" }, ic, name, el("button", { type: "button", class: "l", "aria-label": "Remove " + l.name, onclick: (e) => { e.stopPropagation(); removeLoad(l.id); } }, "✕")),
        el("div", { class: "row" }, field("Weight", mk("w", "Weight", (i) => { const v = wOut(i.value); if (isFinite(v)) { l.w = v; commit(); } syncLoadFields(); redraw(); }), wLabel()), where),
        el("details", { class: "mgr" }, el("summary", {}, "Exact position"),
          el("div", { class: "row" }, pos("z", "Along (from stem)", "z"), pos("x", "Across (+ starboard)", "x"), pos("y", "Height", "y")),
          el("label", { class: "hd-chk" }, auto, el("span", {}, "Height follows the hull (sits on the bottom or seat)"))));
      (q.lin = q.lin || new Map()).set(l.id, ins);
      return row;
    }
    function renderLoads() {
      if (!q.loadList) return;
      q.lin = new Map(); q.unitName = q.unitName.filter((e) => !e.dataset.ld); const n0 = q.unitName.length;
      q.loadList.replaceChildren(...S.loads.map(loadRow));
      q.unitName.slice(n0).forEach((e) => { e.dataset.ld = "1"; });
      q.loadEmpty.hidden = S.loads.length > 0;
      syncLoadFields();
    }
    function syncLoadFields() {
      if (!q.lin) return;
      S.loads.forEach((l) => {
        const ins = q.lin.get(l.id); if (!ins) return;
        const set = (k, v) => { if (document.activeElement !== ins[k]) ins[k].value = v; };
        set("w", wIn(l.w)); set("z", fd(l.z)); set("x", fd(l.x)); set("y", fd(l.y)); ins.auto.checked = l.ymode !== "manual";
      });
      const sum = S.loads.reduce((t, l) => t + l.w, 0);
      if (q.loadTotal) q.loadTotal.textContent = S.loads.length ? S.loads.length + " on board: " + wt(sum) + "  ·  hull " + wt(S.water.load) + "  ·  total " + wt(sum + S.water.load) : "";
    }
    /* drag a weight out of the palette and drop it on the drawing (or tap it to add it in its usual place) */
    function startPaletteDrag(type, e) {
      if (e.button) return;
      e.preventDefault();
      const start = [e.clientX, e.clientY], T = LOAD_TYPES[type]; let ghost = null, moved = false;
      const over = (ev) => document.elementFromPoint(ev.clientX, ev.clientY) === q.main;
      const mv = (ev) => {
        if (!moved && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) < 6) return;
        moved = true;
        if (!ghost) { ghost = el("div", { class: "hd-ghost" }); ghost.innerHTML = '<svg viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" style="color:' + T.color + '">' + T.icon + "</svg><span>" + T.label + "</span>"; document.body.append(ghost); }
        ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px";
        const on = over(ev);
        q.main.classList.toggle("drop", on); ghost.style.display = on ? "none" : "";        // over the drawing the model itself is the ghost
        S.dragging = true; S.ghost = on ? dropPos(type, ev.clientX, ev.clientY) : null; redraw();
      };
      const done = (ev, ok) => {
        window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
        if (ghost) ghost.remove(); q.main.classList.remove("drop");
        S.ghost = null; S.dragging = false; redraw();
        if (!ok) return;
        if (!moved) { addLoad(makeLoad(type)); return; }
        if (over(ev)) dropOnCanvas(type, ev.clientX, ev.clientY);
      };
      const up = (ev) => done(ev, true), cancel = (ev) => done(ev, false);
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
    }
    /* where a weight dragged from the shelf would land if dropped at this screen position */
    function dropPos(type, cx, cy) {
      const r = q.main.getBoundingClientRect(), p = [cx - r.left, cy - r.top], l = makeLoad(type), b = HC.bounds(S.h);
      if (S.view === "plan") { const f = q.main._f; l.z = f.U(p[0]); l.x = f.V(p[1]); }
      else if (S.view === "profile") { l.z = q.main._f.U(p[0]); l.x = 0; }
      else if (S.view === "section") { l.x = q.main._f.U(p[0]); l.z = HC.meanZ(S.h, S.bh); }
      else if (S.view === "3d") {
        const pr = proj(r.width, r.height), tmp = { type, x: 0, z: (b.minZ + b.maxZ) / 2 }, hit = pr.unproject(p[0], p[1], autoY(tmp));
        if (hit) { l.x = hit[0]; l.z = hit[1]; }
      }
      clampLoad(l); if (l.ymode !== "manual") l.y = r2(autoY(l));
      return l;
    }
    const dropOnCanvas = (type, cx, cy) => addLoad(dropPos(type, cx, cy));
    function dragLoad(d, p, cv) {
      const l = loadById(d.id); if (!l) return;
      const b = HC.bounds(S.h);
      if (d.kind === "load3") {
        const pr = proj(cv.clientWidth, cv.clientHeight), hit = pr.unproject(p[0], p[1], l.y);
        if (!hit) return; l.x = hit[0] + d.off[0]; l.z = hit[1] + d.off[1];
      } else {
        const f = cv._f, u = f.U(p[0]), v = f.V(p[1]);
        if (S.view === "plan") { l.z = u + d.off[0]; l.x = v + d.off[1]; } else { l.z = u + d.off[0]; l.y = v + d.off[1]; l.ymode = "manual"; }
      }
      clampLoad(l);
      if (l.ymode !== "manual") l.y = r2(autoY(l)); else l.y = r2(l.y);
      redraw();
    }
    const loadHit2 = (cv, p) => { const hs = cv._lhits || []; for (let i = hs.length - 1; i >= 0; i--) { const t = hs[i]; if (p[0] >= t.x0 && p[0] <= t.x1 && p[1] >= t.y0 && p[1] <= t.y1) return t.id; } return null; };
    const loadHit3 = (cv, p) => { let best = null, ba = 1e18; (cv._lhits || []).forEach((t) => { if (p[0] >= t.x0 - 4 && p[0] <= t.x1 + 4 && p[1] >= t.y0 - 4 && p[1] <= t.y1 + 4) { const a = (t.x1 - t.x0) * (t.y1 - t.y0); if (a < ba) { ba = a; best = t.id; } } }); return best; };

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
      const th = S.ang.heel * Math.PI / 180, ph = S.ang.pitch * Math.PI / 180;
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
      // weights on board, and where the boat's buoyancy and gravity act
      if (view === "plan" || view === "profile" || view === "section") {
        const lh = []; cv._lhits = lh;
        (S.ghost && !small ? S.loads.concat([S.ghost]) : S.loads).forEach((l) => {
          const gh = l === S.ghost, T = LOAD_TYPES[l.type]; let X0 = 1e9, Y0 = 1e9, X1 = -1e9, Y1 = -1e9;
          boxesOf(l).forEach((bx) => {
            let u0, u1, v0, v1;
            if (view === "plan") { u0 = l.z + bx.c[0] - bx.s[0] / 2; u1 = l.z + bx.c[0] + bx.s[0] / 2; v0 = l.x + bx.c[1] - bx.s[1] / 2; v1 = l.x + bx.c[1] + bx.s[1] / 2; }
            else if (view === "profile") { u0 = l.z + bx.c[0] - bx.s[0] / 2; u1 = l.z + bx.c[0] + bx.s[0] / 2; v0 = l.y + bx.c[2] - bx.s[2] / 2; v1 = l.y + bx.c[2] + bx.s[2] / 2; }
            else { u0 = l.x + bx.c[1] - bx.s[1] / 2; u1 = l.x + bx.c[1] + bx.s[1] / 2; v0 = l.y + bx.c[2] - bx.s[2] / 2; v1 = l.y + bx.c[2] + bx.s[2] / 2; }
            const a = f.X(u0), b2 = f.X(u1), c2 = f.Y(v1), d2 = f.Y(v0);
            ctx.fillStyle = T.color; ctx.globalAlpha = gh ? 0.5 : view === "section" ? 0.4 : 0.88; ctx.fillRect(a, c2, b2 - a, d2 - c2);
            ctx.globalAlpha = 1; ctx.strokeStyle = gh ? P["--acc"] : P["--ink"]; ctx.lineWidth = gh ? 2 : 1; ctx.setLineDash(gh ? [5, 3] : []); ctx.strokeRect(a, c2, b2 - a, d2 - c2); ctx.setLineDash([]);
            X0 = Math.min(X0, a); X1 = Math.max(X1, b2); Y0 = Math.min(Y0, c2); Y1 = Math.max(Y1, d2);
          });
          const on = l.id === S.selLoad;
          if (!small) {
            if (on) { ctx.strokeStyle = P["--acc"]; ctx.lineWidth = 3; ctx.setLineDash([6, 3]); ctx.strokeRect(X0 - 4, Y0 - 4, X1 - X0 + 8, Y1 - Y0 + 8); ctx.setLineDash([]); }
            ctx.font = "700 12px " + getComputedStyle(root).fontFamily; ctx.textAlign = "center"; ctx.lineWidth = 3; ctx.strokeStyle = P["--card"]; ctx.fillStyle = P["--ink"];
            const tx = (X0 + X1) / 2, ty = Y0 - 6; ctx.strokeText(wt(l.w), tx, ty); ctx.fillText(wt(l.w), tx, ty);
          }
          if (!gh) lh.push({ id: l.id, x0: X0, y0: Y0, x1: X1, y1: Y1 });
        });
        const w = S.hy;
        if (!small && w && S.water.show && w.cb) {
          const mark = (u, v, label, col) => {
            const x = f.X(u), y = f.Y(v);
            ctx.strokeStyle = col; ctx.fillStyle = P["--card"]; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill(); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x - 12, y); ctx.lineTo(x + 12, y); ctx.moveTo(x, y - 12); ctx.lineTo(x, y + 12); ctx.stroke();
            ctx.fillStyle = col; ctx.font = "700 12px " + getComputedStyle(root).fontFamily; ctx.textAlign = "left"; ctx.fillText(label, x + 10, y - 9);
          };
          const at = (p) => (view === "plan" ? [p[2], p[0]] : view === "profile" ? [p[2], p[1]] : [p[0], p[1]]);
          mark(...at(w.cb), "B", "#1f7bff"); if (w.cg) mark(...at(w.cg), "G", P["--acc"]);
        }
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
    function proj(W, H, level) {
      const b = HC.bounds(S.h), cx = 0, cy = (b.maxY + b.minY) / 2, cz = (b.minZ + b.maxZ) / 2;
      const ya = S.cam.yaw * Math.PI / 180, pa = S.cam.pitch * Math.PI / 180, cyw = Math.cos(ya), syw = Math.sin(ya), cp = Math.cos(pa), sp = Math.sin(pa);
      /* the boat's own attitude: tip the model by its heel and trim so the water is level on the screen */
      let E1 = [1, 0, 0], N = [0, 1, 0], E2 = [0, 0, 1];
      if (!level && S.water.show && (S.ang.heel || S.ang.pitch)) {
        const D = Math.PI / 180, th = S.ang.heel * D, ph = S.ang.pitch * D;
        N = [-Math.sin(th), Math.cos(th) * Math.cos(ph), -Math.cos(th) * Math.sin(ph)];
        E1 = [Math.cos(th), Math.sin(th) * Math.cos(ph), -Math.sin(th) * Math.sin(ph)];
        E2 = [E1[1] * N[2] - E1[2] * N[1], E1[2] * N[0] - E1[0] * N[2], E1[0] * N[1] - E1[1] * N[0]];
      }
      const rot = (p) => {
        const qx = p[0] - cx, qy = p[1] - cy, qz = p[2] - cz;
        const x = qx * E1[0] + qy * E1[1] + qz * E1[2], y = qx * N[0] + qy * N[1] + qz * N[2], z = qx * E2[0] + qy * E2[1] + qz * E2[2];
        const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw;
        return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
      };
      let m = 1e-6; const r = Math.hypot(b.maxX, (b.maxY - b.minY) / 2, (b.maxZ - b.minZ) / 2);
      const s = Math.min(W * 0.44, H * 0.62) / Math.max(r, m) * S.cam.z;
      /* the point on the plane y = Y (in the boat's own frame) that a screen position shows; null when edge-on */
      const c0 = rot([cx, cy, cz]), M = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => { const v = rot([cx + e[0], cy + e[1], cz + e[2]]); return [v[0] - c0[0], v[1] - c0[1], v[2] - c0[2]]; });
      const unproject = (px, py, Y) => {
        const v = [(px - W / 2) / s, (H / 2 - py) / s];
        const A = M[0][1] * v[0] + M[1][1] * v[1], den = M[2][1];
        if (Math.abs(den) < 0.05) return null;
        const t = (Y - cy - A) / den, w = [v[0], v[1], t];
        const out = [0, 1, 2].map((k) => M[0][k] * w[0] + M[1][k] * w[1] + M[2][k] * w[2]);   // M is a rotation: its transpose undoes it
        return [out[0] + cx, out[2] + cz];
      };
      return { rot, s, unproject, X: (v) => W / 2 + v[0] * s, Y: (v) => H / 2 - v[1] * s };
    }
    const lightVec = () => { const a = S.light.az * Math.PI / 180, e = S.light.el * Math.PI / 180; return [Math.cos(e) * Math.sin(a), Math.cos(e) * Math.cos(a), Math.sin(e)]; };
    function draw3D(cv, small, mode) {
      const { ctx, W, H } = size(cv); ctx.clearRect(0, 0, W, H);
      const frameMode = mode === "frame";
      const h = S.h, pr = proj(W, H, frameMode), sp = (p) => { const v = pr.rot(p); return [pr.X(v), pr.Y(v), v[2]]; };
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      const mir = (p) => [-p[0], p[1], p[2]];
      const bd = HC.bounds(h), w = S.hy, showWater = !frameMode && !small && w && S.water.show;
      // the water surface:  a*x + b*y + c*z = d
      const th = S.ang.heel * Math.PI / 180, ph = S.ang.pitch * Math.PI / 180;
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
      const base = rgb(P["--teal"]), alt = rgb(P["--sage"]), UNDER = [140, 200, 255];   // the part under the water is light blue
      /* one flat face, shaded, split at the waterline so the water never cuts through it */
      const ghostItems = [];
      const face = (pts, col, keep, ghost) => {
        const R = pts.map((p) => pr.rot(p)); let nx = 0, ny = 0, nz = 0;
        for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
        const nl = Math.hypot(nx, ny, nz); if (nl < 1e-9) return;
        let nn = [nx / nl, ny / nl, nz / nl];
        let shade;                                                          // colour -> lit colour for this face
        if (S.light.on) {
          if (nn[2] < 0) nn = nn.map((v) => -v);                            // use the face that looks at us
          const L = lightVec(), dif = Math.max(0, nn[0] * L[0] + nn[1] * L[1] + nn[2] * L[2]);
          const hv = [L[0], L[1], L[2] + 1], hl = Math.hypot(...hv), spec = Math.pow(Math.max(0, (nn[0] * hv[0] + nn[1] * hv[1] + nn[2] * hv[2]) / hl), 6 + S.light.shine * 0.8) * S.light.shine / 100;
          const k = S.light.amb / 100 + S.light.bright / 100 * dif, tint = S.light.warm ? [1, 0.93, 0.8] : [1, 1, 1];
          shade = (c) => c.map((v, i) => Math.round(HC.clamp(v * k * tint[i] + 255 * spec * tint[i], 0, 255)));
        } else { const lit = 0.45 + 0.55 * Math.abs((nx * -0.3 + ny * 0.7 + nz * 0.65) / nl); shade = (c) => c.map((v) => Math.round(v * lit)); }
        if (ghost) { const r = pts.map((p) => pr.rot(p)); ghostItems.push({ z: r.reduce((t, v) => t + v[2], 0) / r.length, pts: r.map((v) => [pr.X(v), pr.Y(v)]), col: shade(col), alpha: typeof ghost === "number" ? ghost : 0.55 }); return; }
        const put = (poly3, layer) => { if (poly3.length < 3) return; const r = poly3.map((p) => pr.rot(p)); layers[layer].push({ z: r.reduce((t, v) => t + v[2], 0) / r.length, pts: r.map((v) => [pr.X(v), pr.Y(v)]), col: shade(layer === 0 && showWater && !keep ? UNDER : col) }); };
        if (!showWater) put(pts, 1);
        else { const fs = pts.map(side); if (fs.every((v) => v <= 0)) put(pts, 0); else if (fs.every((v) => v >= 0)) put(pts, 1); else { put(clip(pts, true), 0); put(clip(pts, false), 1); } }
      };
      /* the cut bulkheads as plates at their stations, the runners, the end plates */
      const addSkeleton = (items) => {
        const cons = HB.construction(h, S.build), wood = [226, 190, 132], woodSide = [188, 150, 96];
        const fill = (pts, c, a) => { ctx.globalAlpha = a == null ? 1 : a; ctx.fillStyle = "rgb(" + c.join(",") + ")"; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };
        const o0 = pr.rot([0, 0, 0]), nz = pr.rot([0, 0, 1])[2] - o0[2];            // does +z point toward the viewer?
        cons.frames.forEach((f) => {
          const z0 = f.zc - f.t / 2, z1 = f.zc + f.t / 2, S3 = (pt, z) => { const v = pr.rot([pt[0], pt[1], z]); return [pr.X(v), pr.Y(v)]; };
          let cx = 0, cy = 0; f.outline.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= f.outline.length; cy /= f.outline.length;
          const cr = pr.rot([cx, cy, f.zc]);
          items.push({ z: cr[2], draw: () => {
            const front = f.outline.map((p) => S3(p, z0)), back = f.outline.map((p) => S3(p, z1)), far = nz > 0 ? front : back, near = nz > 0 ? back : front;
            const cutPaths = (z) => f.cuts.map((c) => c.map((p) => S3(p, z)));
            const face2 = (pts, cuts, c) => { fill(pts, c); cuts.forEach((cu) => { ctx.moveTo(cu[0][0], cu[0][1]); cu.forEach((p) => ctx.lineTo(p[0], p[1])); ctx.closePath(); }); ctx.fill("evenodd"); ctx.globalAlpha = 1; ctx.strokeStyle = P["--ink"]; ctx.lineWidth = 1; ctx.stroke(); };
            face2(far, cutPaths(nz > 0 ? z0 : z1), woodSide);
            for (let k = 0; k < f.outline.length; k++) { const a = front[k], b = front[(k + 1) % front.length], c2 = back[(k + 1) % back.length], d = back[k]; fill([a, b, c2, d], woodSide); ctx.fill(); ctx.globalAlpha = 0.5; ctx.strokeStyle = P["--ink"]; ctx.lineWidth = 0.6; ctx.stroke(); ctx.globalAlpha = 1; }
            f.cuts.forEach((cu) => { const fr = cu.map((p) => S3(p, z0)), bk = cu.map((p) => S3(p, z1)); for (let k = 0; k < cu.length; k++) { fill([fr[k], fr[(k + 1) % cu.length], bk[(k + 1) % cu.length], bk[k]], woodSide); ctx.fill(); } });
            face2(near, cutPaths(nz > 0 ? z1 : z0), wood);
            if (S.cons.labels && !small) { const top = f.outline.reduce((m, p) => (p[1] > m[1] ? p : m), f.outline[0]), tp = S3([top[0], top[1] + 0.02 * HC.bounds(h).loa], f.zc); ctx.fillStyle = P["--ink"]; ctx.font = "700 11px " + getComputedStyle(root).fontFamily; ctx.textAlign = "center"; ctx.fillText(f.name.replace(/ @.*/, ""), tp[0], tp[1] - 3); }
          } });
        });
        if (S.cons.runners) cons.runners.forEach((r) => r.paths.forEach((path) => {
          for (let i = 0; i + 1 < path.length; i++) {
            const A = pr.rot(path[i]), B2 = pr.rot(path[i + 1]);
            items.push({ z: (A[2] + B2[2]) / 2 - 0.5, draw: () => { ctx.strokeStyle = "rgb(150,104,52)"; ctx.lineWidth = Math.max(2, r.w * pr.s * 1.2); ctx.lineCap = "butt"; ctx.beginPath(); ctx.moveTo(pr.X(A), pr.Y(A)); ctx.lineTo(pr.X(B2), pr.Y(B2)); ctx.stroke(); ctx.lineCap = "round"; } });
          }
        }));
        if (S.cons.ends) cons.ends.forEach((e) => {
          const R = e.ring.map((p) => pr.rot(p)); if (R.length < 3) return;
          items.push({ z: R.reduce((t, v) => t + v[2], 0) / R.length, draw: () => { fill(R.map((v) => [pr.X(v), pr.Y(v)]), wood, 0.55); ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = P["--ink"]; ctx.lineWidth = 1; ctx.stroke(); } });
        });
      };
      const drawLayer = (l) => {
        l.sort((p, q) => p.z - q.z);                                        // far faces first
        ctx.lineWidth = 0.8; ctx.strokeStyle = P["--ink"];
        l.forEach((t) => {
          if (t.draw) { t.draw(); return; }
          if (t.line) { ctx.strokeStyle = "#1f7bff"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(t.line[0][0], t.line[0][1]); ctx.lineTo(t.line[1][0], t.line[1][1]); ctx.stroke(); return; }
          ctx.lineWidth = 0.8; ctx.strokeStyle = P["--ink"];
          ctx.fillStyle = "rgb(" + t.col.join(",") + ")"; ctx.beginPath(); t.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 0.8; ctx.stroke(); ctx.globalAlpha = 1; });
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
      const drawWater = (lineToo) => {
        const loops = waterLoops(), mx = bd.maxX * 1.3 + 2, yy = (x, z) => (wd - wa * x - wc * z) / wb;
        ctx.beginPath();
        [[-mx, bd.minZ - 4], [mx, bd.minZ - 4], [mx, bd.maxZ + 4], [-mx, bd.maxZ + 4]].forEach(([x, z], i) => { const p = sp([x, yy(x, z), z]); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
        ctx.closePath();
        loops.forEach((l) => { l.forEach((p, i) => { const s = sp(p); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.closePath(); });
        ctx.fillStyle = "#2a8cff"; ctx.globalAlpha = 0.2; ctx.fill("evenodd"); ctx.globalAlpha = 1;      // water, with a hole where the boat sits
        if (lineToo) { ctx.strokeStyle = "#1f7bff"; ctx.lineWidth = 4; loops.forEach((l) => poly(ctx, l.map(sp), false)); }   // the water line on the hull
      };
      const skinMode = frameMode ? S.cons.skin : "solid", skinG = skinMode === "ghost" ? 0.2 : false;
      const skin = (pts, col, keep) => { if (skinMode !== "off") face(pts, col, keep, skinG); };
      if (S.shaded || frameMode) {
        for (let c = 0; c < h.n - 1; c++) for (let i = 0; i < 12; i++) for (const m of [false, true]) {
          const f = (p) => (m ? mir(p) : p);
          skin([f(h.virt[i][c]), f(h.virt[i + 1][c]), f(h.virt[i + 1][c + 1]), f(h.virt[i][c + 1])], c % 2 ? alt : base);
        }
        if (Math.max(...h.virt.map((s) => s[0][0])) > 0.25) for (let i = 0; i < 12; i++) skin([h.virt[i][0], h.virt[i + 1][0], mir(h.virt[i + 1][0]), mir(h.virt[i][0])], base);
        for (const i of [12, 0]) {                                          // the transom (and the stem, if it has any width)
          const ring = h.virt[i].map((p) => p).concat(h.virt[i].slice().reverse().map(mir));
          skin(ring, alt);
        }
        if (!small) cv._lhits = [];
        (frameMode ? [] : S.loads).forEach((l) => {                          // the weights, as simple boxes
          const T = LOAD_TYPES[l.type], col = rgb(T.color); let X0 = 1e9, Y0 = 1e9, X1 = -1e9, Y1 = -1e9;
          boxesOf(l).forEach((bx) => {
            const cx = l.x + bx.c[1], cy = l.y + bx.c[2], cz = l.z + bx.c[0], hx = bx.s[1] / 2, hy = bx.s[2] / 2, hz = bx.s[0] / 2;
            const C = (a, b, c) => [cx + a * hx, cy + b * hy, cz + c * hz];
            [[[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]],
              [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]]
              .forEach((f4) => face(f4.map((c) => C(...c)), col, true));
            if (!small) for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) { const s = sp(C(a, b, c)); X0 = Math.min(X0, s[0]); X1 = Math.max(X1, s[0]); Y0 = Math.min(Y0, s[1]); Y1 = Math.max(Y1, s[1]); }
          });
          if (!small) cv._lhits.push({ id: l.id, x0: X0, y0: Y0, x1: X1, y1: Y1 });
        });
        const tk = S.build.t;
        if (tk > 0) {                                                       // the skin has a real thickness: an inside face, a top edge and end edges
          const inn = HB.innerSurface(h, tk), ic = base.map((v) => Math.round(v * 0.82)), ica = alt.map((v) => Math.round(v * 0.82)), edge = [224, 198, 146];
          const side = (p, m) => (m ? mir(p) : p);
          for (const m of [false, true]) {
            for (let c = 0; c < h.n - 1; c++) for (let i = 0; i < 12; i++) skin([side(inn[i][c], m), side(inn[i + 1][c], m), side(inn[i + 1][c + 1], m), side(inn[i][c + 1], m)], c % 2 ? ica : ic, true);
            for (let i = 0; i < 12; i++) skin([side(h.virt[i][h.n - 1], m), side(h.virt[i + 1][h.n - 1], m), side(inn[i + 1][h.n - 1], m), side(inn[i][h.n - 1], m)], edge, true);
            for (const i of [0, 12]) for (let c = 0; c < h.n - 1; c++) skin([side(h.virt[i][c], m), side(h.virt[i][c + 1], m), side(inn[i][c + 1], m), side(inn[i][c], m)], edge, true);
          }
          if (Math.max(...h.virt.map((s) => s[0][0])) > 0.25) for (let i = 0; i < 12; i++) skin([inn[i][0], inn[i + 1][0], mir(inn[i + 1][0]), mir(inn[i][0])], ic, true);
        }
        // The hull is solid: the water goes down first, then every face and the blue waterline are sorted together by depth.
        const all = layers[0].concat(layers[1]);
        if (frameMode) addSkeleton(all);
        if (showWater) {
          drawWater(false);
          waterLoops().forEach((l) => { for (let k = 0; k + 1 < l.length; k++) { const A = pr.rot(l[k]), B = pr.rot(l[k + 1]); all.push({ z: (A[2] + B[2]) / 2 + 2.5, line: [[pr.X(A), pr.Y(A)], [pr.X(B), pr.Y(B)]] }); } });
        }
        drawLayer(all);
        if (S.ghost && !small && !frameMode) {                                           // the model being dragged in: see-through, on top
          const l = S.ghost, col = rgb(LOAD_TYPES[l.type].color);
          boxesOf(l).forEach((bx) => {
            const cx = l.x + bx.c[1], cy = l.y + bx.c[2], cz = l.z + bx.c[0], hx = bx.s[1] / 2, hy = bx.s[2] / 2, hz = bx.s[0] / 2, C = (a, b, c) => [cx + a * hx, cy + b * hy, cz + c * hz];
            [[[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]],
              [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]].forEach((f4) => face(f4.map((c) => C(...c)), col, true, true));
          });
          ghostItems.sort((a, b) => a.z - b.z);
          ghostItems.forEach((t) => { ctx.globalAlpha = t.alpha; ctx.fillStyle = "rgb(" + t.col.join(",") + ")"; ctx.beginPath(); t.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = P["--acc"]; ctx.lineWidth = 1.5; ctx.setLineDash([5, 3]); ctx.stroke(); ctx.setLineDash([]); });
        }
      }
      if (frameMode && skinMode === "ghost") {                             // the skin, see-through, over the skeleton
        ghostItems.sort((a, b) => a.z - b.z);
        ghostItems.forEach((t) => { ctx.globalAlpha = t.alpha; ctx.fillStyle = "rgb(" + t.col.join(",") + ")"; ctx.beginPath(); t.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 0.3; ctx.strokeStyle = P["--ink"]; ctx.lineWidth = 0.8; ctx.stroke(); ctx.globalAlpha = 1; });
      }
      if (!S.shaded && !frameMode) {                                       // wireframe: lines only
        for (let c = 0; c < h.n; c++) {
          ctx.strokeStyle = chineColor(c); ctx.lineWidth = small ? 1 : c === h.n - 1 ? 2.2 : 1.6;
          for (const m of [false, true]) poly(ctx, h.virt.map((s) => sp(m ? mir(s[c]) : s[c])));
        }
        ctx.strokeStyle = P["--mute"]; ctx.lineWidth = 1; ctx.globalAlpha = 0.6;
        for (let b = 0; b < 13; b++) poly(ctx, h.virt[b].map((p) => sp(p)).concat(h.virt[b].slice().reverse().map((p) => sp(mir(p)))));
        ctx.globalAlpha = 1;
        if (showWater) drawWater(true);
        (S.ghost && !small ? S.loads.concat([S.ghost]) : S.loads).forEach((l) => {                  // weights as wire boxes
          ctx.strokeStyle = l === S.ghost ? P["--acc"] : LOAD_TYPES[l.type].color; ctx.lineWidth = small ? 1 : 2; ctx.setLineDash(l === S.ghost ? [5, 3] : []);
          boxesOf(l).forEach((bx) => {
            const cx = l.x + bx.c[1], cy = l.y + bx.c[2], cz = l.z + bx.c[0], hx = bx.s[1] / 2, hy = bx.s[2] / 2, hz = bx.s[0] / 2, C = (a, b, c) => sp([cx + a * hx, cy + b * hy, cz + c * hz]);
            for (const a of [-1, 1]) for (const b of [-1, 1]) { poly(ctx, [C(a, b, -1), C(a, b, 1)]); poly(ctx, [C(a, -1, b), C(a, 1, b)]); poly(ctx, [C(-1, a, b), C(1, a, b)]); }
          });
          ctx.setLineDash([]);
        });
        if (!small) { cv._lhits = []; S.loads.forEach((l) => { let X0 = 1e9, Y0 = 1e9, X1 = -1e9, Y1 = -1e9; boxesOf(l).forEach((bx) => { for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) { const s = sp([l.x + bx.c[1] + a * bx.s[1] / 2, l.y + bx.c[2] + b * bx.s[2] / 2, l.z + bx.c[0] + c * bx.s[0] / 2]); X0 = Math.min(X0, s[0]); X1 = Math.max(X1, s[0]); Y0 = Math.min(Y0, s[1]); Y1 = Math.max(Y1, s[1]); } }); cv._lhits.push({ id: l.id, x0: X0, y0: Y0, x1: X1, y1: Y1 }); }); }
      }                                                                    // shaded: solid faces only, so nothing shows through the walls
      if (!small && S.selLoad) { const t = (cv._lhits || []).find((x) => x.id === S.selLoad); if (t) { ctx.strokeStyle = P["--acc"]; ctx.lineWidth = 3; ctx.setLineDash([6, 3]); ctx.strokeRect(t.x0 - 4, t.y0 - 4, t.x1 - t.x0 + 8, t.y1 - t.y0 + 8); ctx.setLineDash([]); } }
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
      const Wt = S.water;
      if (S.dragging && S.hy) { /* placing something: the boat stays exactly where it is until you let go */ }
      else if (Wt.mode === "load") {
        S.hy = HC.floatBoat(S.h, { hullW: Wt.load, loads: S.loads, auto: Wt.auto, heel: Wt.heel, pitch: Wt.pitch, salt: Wt.salt, fast: S.dragging });
        S.ang = { heel: S.hy.heel, pitch: S.hy.pitch };
        if (Wt.auto) { q.wheel.value = (Math.round(S.ang.heel * 10) / 10).toString(); q.wpitch.value = (Math.round(S.ang.pitch * 10) / 10).toString(); q.rheel.value = String(Math.round(S.ang.heel)); q.rpitch.value = String(Math.round(S.ang.pitch)); }
      } else {
        S.hy = HC.hydro(S.h, { wl: Wt.wl, heel: Wt.heel, pitch: Wt.pitch, salt: Wt.salt });
        S.ang = { heel: Wt.heel, pitch: Wt.pitch };
      }
      VIEWS.forEach(([v]) => { const cv = q.thumb[v]; if (v === "3d") draw3D(cv, true); else if (v === "frame") draw3D(cv, true, "frame"); else draw2D(cv, v, true); });
      if (S.view === "3d") draw3D(q.main, false); else if (S.view === "frame") draw3D(q.main, false, "frame"); else if (S.view in S.vp) draw2D(q.main, S.view, false);
      paintReadouts();
      paintSelBar();
      syncLoadFields();
    }
    function paintReadouts() {
      const b = HC.bounds(S.h);
      q.size.textContent = "Length " + fd(b.loa) + "  ·  Beam " + fd(b.beam) + "  ·  Depth " + fd(b.depth) + " " + unitName();
      const w = S.hy; if (!w) return;
      const auto = S.water.mode === "load" && S.water.auto, fb = w.free;
      const rows = [
        ["Displacement", vol(w.vol) + "  =  " + wt(w.weight)],
        ["Water height (mid-hull)", w.sinks ? "over the sheer: it sinks" : fd(w.wl) + " " + unitName() + " above the keel"],
        ["Draft", fd(w.draft) + " " + unitName()],
      ];
      if (S.water.mode === "load" && !w.sinks) {
        rows.push(["Trim", Math.abs(S.ang.pitch) < 0.05 ? "level" : (S.ang.pitch > 0 ? "bow up " : "bow down ") + Math.abs(S.ang.pitch).toFixed(1) + "°"],
          ["Heel", Math.abs(S.ang.heel) < 0.05 ? "upright" : Math.abs(S.ang.heel).toFixed(1) + "° to " + (S.ang.heel > 0 ? "starboard" : "port")],
          ["Draft at stem / stern", fd(w.fore) + " / " + fd(w.aft) + " " + unitName()],
          ["Lowest freeboard", fb ? fd(fb.min) + " " + unitName() + (fb.min < 0 ? "  (water over the side!)" : "  at " + fb.at) : "n/a", fb && fb.min < 0 ? "bad" : ""],
          ["Freeboard at transom", fb ? fd(fb.transom) + " " + unitName() : "n/a", fb && fb.transom < 0 ? "bad" : ""]);
        if (S.loads.length || S.water.auto) rows.push(["Weights on board", wt(w.loadW) + " + hull " + wt(w.hullW)]);
        if (auto && w.capsize) rows.push(["Capsizes", "to " + w.capsize + ": the weight is too far over for this hull to balance (shown at 60°)", "bad"]);
        else if (auto && !w.converged) rows.push(["Note", "could not find a steady position: it may capsize", "bad"]);
        else if (auto && !w.stable) rows.push(["Note", "unstable: it wants to flop to one side", "bad"]);
      } else if (S.loads.length) rows.push(["Note", "weights only count when the water is set from the total weight", "bad"]);
      rows.push(["Waterline length / beam", fd(w.lwl) + " / " + fd(w.bwl) + " " + unitName()],
        ["Block coefficient", w.cbk ? w.cbk.toFixed(2) : "n/a"],
        ["Centre of buoyancy", "z " + fd(w.cb[2]) + "  y " + fd(w.cb[1]) + "  x " + fd(w.cb[0])],
        ["Centre of gravity", "z " + fd(w.cg[2]) + "  y " + fd(w.cg[1]) + "  x " + fd(w.cg[0])]);
      if (S.ang.heel && !auto) rows.push(["Righting arm", fd(w.gz) + " " + unitName() + (w.gz < 0 ? "  (tipping it further)" : ""), w.gz < 0 ? "bad" : ""], ["Righting moment", momentTxt(w.weight, w.gz)]);
      if (S.scale.on && w.cb) {
        const N = S.scale.ratio, ftm = (inch) => (inch * N / 12).toFixed(1) + " ft (" + (inch * N * 0.0254).toFixed(1) + " m)", kn = 1.34 * Math.sqrt(Math.max(0, w.lwl) / 12), full = w.weight * N ** 3;
        rows.push(["Scale", "1 : " + N, "head"], ["Full-size length", ftm(b.loa)], ["Full-size beam", ftm(b.beam)],
          ["Full-size displacement", full >= 4400 ? (full * 0.000453592).toFixed(2) + " tonnes" : Math.round(full) + " lb (" + Math.round(full * 0.4536) + " kg)"],
          ["Hull speed, model / full size", kn.toFixed(1) + " / " + (kn * Math.sqrt(N)).toFixed(1) + " kn  (" + (kn * 1.852).toFixed(1) + " / " + (kn * Math.sqrt(N) * 1.852).toFixed(1) + " km/h)"]);
        if (S.scale.proto > 0) {
          const tgt = S.scale.proto / N ** 3, diff = tgt - w.weight;
          rows.push(["Weight for scale lines", wt(tgt)], [diff >= 0 ? "Ballast to add" : "Over scale weight by", wt(Math.abs(diff)) + (diff < 0 ? "  (sits deeper than the prototype)" : ""), diff < 0 ? "bad" : ""]);
        }
      }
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
        if (is3d(S.view)) {
          const lid = S.view === "3d" ? loadHit3(cv, p) : null;
          if (lid) {
            const l = loadById(lid), pr = proj(cv.clientWidth, cv.clientHeight), at = pr.unproject(p[0], p[1], l.y);
            S.selLoad = lid; S.sel = null; S.dragging = true; q.loadList.querySelectorAll(".hd-load").forEach((d) => d.classList.toggle("sel", d.dataset.id === lid));
            drag = { kind: "load3", id: lid, off: at ? [l.x - at[0], l.z - at[1]] : [0, 0], moved: false }; redraw(); return;
          }
          drag = { kind: "rot", p, yaw: S.cam.yaw, pitch: S.cam.pitch }; S.spin = false; return;
        }
        const hit = nearest(p, e.pointerType === "touch" ? 26 : 14), lid = !hit && S.view !== "section" ? loadHit2(cv, p) : null;
        if (hit) { S.sel = { bh: hit.bh, c: hit.c }; S.bh = hit.bh; S.selLoad = null; syncBhChips(); drag = { kind: "node", moved: false }; }
        else if (lid) {
          const l = loadById(lid), f = cv._f, u = f.U(p[0]), v = f.V(p[1]);
          S.selLoad = lid; S.sel = null; S.dragging = true; q.loadList.querySelectorAll(".hd-load").forEach((d) => d.classList.toggle("sel", d.dataset.id === lid));
          drag = { kind: "load", id: lid, off: S.view === "plan" ? [l.z - u, l.x - v] : [l.z - u, l.y - v], moved: false };
        } else { S.sel = null; S.selLoad = null; drag = { kind: "pan", p, pu: S.vp[S.view].pu, pv: S.vp[S.view].pv }; }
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
        else if (drag.kind === "load" || drag.kind === "load3") { dragLoad(drag, p, cv); drag.moved = true; }
      });
      const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (drag && (drag.kind === "load" || drag.kind === "load3")) { S.dragging = false; if (drag.moved) { commit(); syncLoadFields(); } redraw(); } else if (drag && drag.kind === "node" && drag.moved) commit(); if (!ptrs.size) drag = null; };
      cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      cv.addEventListener("wheel", (e) => {
        e.preventDefault();
        const k = Math.exp(-e.deltaY * 0.0015);
        if (is3d(S.view)) { S.cam.z = HC.clamp(S.cam.z * k, 0.3, 12); redraw(); return; }
        const vp = S.vp[S.view], p = pos(e), f0 = cv._f, u = f0.U(p[0]), v = f0.V(p[1]);
        vp.z = HC.clamp(vp.z * k, 0.4, 40);
        const f1 = frame(S.view, cv._f ? cv.clientWidth : 1, cv.clientHeight, false);
        vp.pu += u - f1.U(p[0]); vp.pv += v - f1.V(p[1]); redraw();
      }, { passive: false });
      cv.addEventListener("keydown", onKey);
    }
    const cam = () => (is3d(S.view) ? S.cam : S.vp[S.view]);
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
      if ((e.key === "Delete" || e.key === "Backspace") && S.selLoad && !S.sel) { e.preventDefault(); removeLoad(S.selLoad); return; }
      if (!/^Arrow/.test(e.key)) return;
      e.preventDefault();
      if (is3d(S.view)) {
        const d = e.shiftKey ? 15 : 5;
        if (e.key === "ArrowLeft") S.cam.yaw -= d; if (e.key === "ArrowRight") S.cam.yaw += d;
        if (e.key === "ArrowUp") S.cam.pitch = Math.min(89, S.cam.pitch + d); if (e.key === "ArrowDown") S.cam.pitch = Math.max(-89, S.cam.pitch - d);
        redraw(); return;
      }
      if (!S.sel && S.selLoad && (S.view === "plan" || S.view === "profile")) {          // nudge the selected weight
        const l = loadById(S.selLoad), st2 = e.shiftKey ? 2 : e.altKey ? 0.125 : 0.5;
        if (l) {
          const mx = e.key === "ArrowRight" ? st2 : e.key === "ArrowLeft" ? -st2 : 0, my = e.key === "ArrowUp" ? st2 : e.key === "ArrowDown" ? -st2 : 0;
          l.z = r2(l.z + mx);
          if (S.view === "plan") l.x = r2(l.x + my); else { l.y = r2(l.y + my); l.ymode = "manual"; }
          clampLoad(l);
          if (l.ymode !== "manual") l.y = r2(autoY(l));
          commit(); syncLoadFields(); redraw();
        }
        return;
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
        if (document.activeElement !== q["w" + k]) q["w" + k].value = k === "wl" ? fd(S.water.wl) : k === "load" ? wIn(S.water.load) : String(Math.round(S.water[k] * 100) / 100);
      });
      q.rheel.value = String(S.water.auto ? Math.round(S.ang.heel) : S.water.heel); q.rpitch.value = String(S.water.auto ? Math.round(S.ang.pitch) : S.water.pitch);
      const lock = S.water.auto && S.water.mode === "load";
      [q.wheel, q.wpitch, q.rheel, q.rpitch].forEach((i) => { i.disabled = lock; });
      q.autoBox.checked = S.water.auto; renderLoads();
      q.modeFull.setAttribute("aria-checked", String(!S.scale.on)); q.modeScale.setAttribute("aria-checked", String(S.scale.on));
      q.shrinkBtn.textContent = "Shrink hull to 1:" + S.scale.ratio; q.growBtn.textContent = "Enlarge ×" + S.scale.ratio + " to full size";
      q.ratio.value = String(S.scale.ratio); syncCards(); syncBuild();
      q.protoUnit.textContent = metric() ? "kg" : "lb"; if (document.activeElement !== q.proto) q.proto.value = S.scale.proto ? String(Math.round(S.scale.proto * (metric() ? 0.45359237 : 1) * 100) / 100) : "";
      q.wmode.value = S.water.mode; q.salt.checked = S.water.salt; q.wshow.checked = S.water.show;
      q.loadRow.hidden = S.water.mode !== "load"; q.wlRow.hidden = S.water.mode === "load";
      q.loadUnit.textContent = wLabel(); q.wunits.value = S.wunit;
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
      const u = el("span", { class: "hd-u" }); if (unit) { u.textContent = unitName(); q.unitName.push(u); }
      return el("label", { class: "hd-f" }, el("span", { class: "hd-fl" }, label), el("span", { class: "hd-fi" }, inp, u));
    }

    /* ---------- pages (DOM, not canvas) ---------- */
    function buildPage() {
      const box = q.page; palette();
      if (S.view === "panels") box.replaceChildren(panelsPage());
      else if (S.view === "export") box.replaceChildren(exportPage());
      else if (S.view === "sheets") box.replaceChildren(sheetsPage());
      else if (S.view === "data") box.replaceChildren(dataPage());
      else if (S.view === "about") box.replaceChildren(aboutPage());
    }
    const svgNS = "http://www.w3.org/2000/svg";
    const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(svgNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.append(e); return e; };
    function pieceSvg(p, wIn) {
      const [w, h] = p.size, pad = Math.max(w, h) * 0.03;
      const svg = svgEl("svg", { viewBox: [-pad, -pad, w + 2 * pad, h + 2 * pad].join(" "), class: "hd-piece", role: "img", "aria-label": p.name, preserveAspectRatio: "xMidYMid meet" });
      svg.style.aspectRatio = (w + 2 * pad) + " / " + (h + 2 * pad);
      svgEl("polygon", { points: p.poly.map((a) => a[0].toFixed(2) + "," + (h - a[1]).toFixed(2)).join(" "), class: "hd-cut" }, svg);
      (p.cuts || []).forEach((sl) => svgEl("polygon", { points: sl.map((a) => a[0].toFixed(3) + "," + (h - a[1]).toFixed(3)).join(" "), class: "hd-cutout" }, svg));
      (p.slots || []).forEach((sl) => svgEl("polygon", { points: sl.map((a) => a[0].toFixed(3) + "," + (h - a[1]).toFixed(3)).join(" "), class: "hd-slot" }, svg));
      (p.holes || []).forEach((q2) => svgEl("circle", { cx: q2[0].toFixed(3), cy: (h - q2[1]).toFixed(3), r: Math.max(q2[2] / 2, w / 400).toFixed(3), class: "hd-hole" }, svg));
      (p.marks || []).forEach((m) => svgEl("line", { x1: m.a[0].toFixed(2), y1: (h - m.a[1]).toFixed(2), x2: m.b[0].toFixed(2), y2: (h - m.b[1]).toFixed(2), class: "hd-mark" }, svg));
      if (p.centre !== undefined) svgEl("line", { x1: p.centre, y1: 0, x2: p.centre, y2: h, class: "hd-mark" }, svg);
      return svg;
    }
    function panelsPage() {
      const pcs = HB.patterns(S.h, S.build), sm = HB.summary(pcs), grid = el("div", { class: "hd-pieces" });
      pcs.forEach((p) => {
        const meta = p.A ? "Edges " + fd(p.chineLen[0]) + " and " + fd(p.chineLen[1]) + " " + unitName() : "";
        const joins = (p.seams || []).map((s) => seamName(s.key) + ": " + (METHOD_TXT[s.method] || s.method)).join(" · ");
        const th = p.kind === "frame" ? S.build.bt : p.kind === "runner" ? p.depth : S.build.t;
        const ringTxt = p.kind === "frame" ? (p.ring === "closed" ? "closed ring (O)" : p.ring === "open" ? "open ring (U)" : "solid plate") + (p.fallback ? " (too small for a ring: solid)" : "") : "";
        grid.append(el("figure", { class: "hd-fig" + (p.optional ? " opt" : "") + (p.kind === "strake" || p.kind === "keel" || p.kind === "deck" || p.kind === "strip" || p.kind === "runner" ? " wide" : ""), title: "Click to make it bigger or smaller", onclick: (e) => e.currentTarget.classList.toggle("wide") },
          pieceSvg(p),
          el("figcaption", {}, el("b", {}, p.name + (p.qty > 1 ? "  ×" + p.qty : "") + (p.optional ? "  (optional)" : "")),
            el("span", {}, p.kind === "runner" ? "stock strip " + fdp(p.size[1]) + " × " + fdp(th) + " × " + fd(p.size[0]) + " " + unitName() : fd(p.size[0]) + " × " + fd(p.size[1]) + " " + unitName() + "  ·  " + fdp(th) + " " + unitName() + " thick"), meta ? el("span", {}, meta) : "", ringTxt ? el("span", {}, ringTxt + (p.notches ? ", " + p.notches + " notches" : "")) : "",
            joins ? el("span", {}, joins) : "", (p.holes && p.holes.length) || p.tabs ? el("span", {}, (p.holes && p.holes.length ? p.holes.length + " holes" : "") + (p.holes && p.holes.length && (p.slots.length || p.tabs) ? ", " : "") + (p.slots && p.slots.length ? p.slots.length + " slots" : "") + (p.tabs ? p.tabs + " tabs" : "")) : "")));
      });
      return el("div", {},
        el("div", { class: "row hd-legend" },
          el("span", { class: "mute" }, sm.bulkheads + " bulkheads · " + sm.holes + " stitch holes · " + sm.slots + " slots · " + sm.tabs + " tabs" + (sm.notches ? " · " + sm.notches + " runner notches" : "")),
          el("span", { class: "hd-lg hole" }, "hole"), el("span", { class: "hd-lg slot" }, "slot for a tab"), el("span", { class: "hd-lg mark" }, "score line (bulkhead / end)"),
          el("span", { class: "grow" }), el("button", { type: "button", class: "p small", onclick: () => setStage("output") }, "Next: lay out the sheets ▸")),
        grid);
    }
    function exportPage() {
      const pcs = HB.patterns(S.h, S.build), nest = HC.nest(pcs, nestOpts());
      const dims = (s) => s.over ? [Math.max(nest.SW, ...s.items.map((t) => t.w)), Math.max(nest.SH, ...s.items.map((t) => t.h))] : [nest.SW, nest.SH];
      const row = (title, desc, ...btns) => el("div", { class: "hd-exrow" }, el("div", {}, el("b", {}, title), el("p", { class: "mute" }, desc)), el("div", { class: "row" }, ...btns));
      const cutList = () => {
        const mat = HB.matOf(S.build).name, L = ["Part,Qty,Length,Width,Thickness,Material,Holes,Slots,Tabs"];
        pcs.filter((p) => !p.optional || S.sheet.deck).forEach((p) => L.push([p.name + (p.stock ? " (stock strip)" : ""), p.qty || 1, fd(p.size[0]), fd(p.size[1]), fdp(p.kind === "frame" ? S.build.bt : p.kind === "runner" ? p.depth : S.build.t), p.stock ? "stock wood" : mat, p.holes.length, p.slots.length, p.tabs || 0].map((v) => '"' + v + '"').join(",")));
        L.push("", '"Lengths in ' + unitName() + '"'); return L.join("\r\n") + "\r\n";
      };
      return el("div", { class: "hd-export" },
        row("Design file", "The hull lines as a Carlson Hulls .hul file (the original program can open it). The build settings and weights stay with the saved design in HomeDrop.", dlBtn("Download .hul", () => download(fileBase() + ".hul", HC.serialize(S.h), "text/plain"))),
        row("3D model", "A closed solid of the outside of the hull, in millimetres, for CAD (STEP), or the hull lines in 3D (DXF).", dlBtn("STEP (.stp)", exportStep), dlBtn("Lines in 3D (DXF)", () => download(fileBase() + "-3d.dxf", HC.dxf3d(S.h), "application/dxf"))),
        row("Cutting files for a laser or CNC", "Every part laid out on sheets of the size you set in Sheets. DXF has layers CUT (outlines), HOLES (stitch holes, as circles), SLOTS, MARKS (score lines) and SHEET. SVG has one file per sheet.",
          dlBtn("Sheets: DXF", () => download(fileBase() + "-sheets.dxf", HC.dxfPatterns(nest), "application/dxf")),
          dlBtn("Sheets: SVG", () => nest.sheets.forEach((s, i) => { const [w, h] = dims(s); download(fileBase() + "-sheet" + (i + 1) + ".svg", HC.svgSheet(s, w, h), "image/svg+xml"); }))),
        row("Parts list", "Every part with its quantity, size, thickness and material, as a spreadsheet file.", dlBtn("Cut list (CSV)", () => download(fileBase() + "-cutlist.csv", cutList(), "text/csv"))),
        row("For marking out by hand", "A table of the offsets of every bulkhead and the points of every flat part.", dlBtn("Offsets list (text)", () => download(fileBase() + "-offsets.txt", HC.offsetsText(S.h, pcs), "text/plain"))));
    }
    const dlBtn = (t, fn) => el("button", { type: "button", class: "p small", onclick: fn }, t);
    function sheetsPage() {
      const pcs = HB.patterns(S.h, S.build), nest = HC.nest(pcs, nestOpts());
      const sz = (k, label) => { const inp = numField("sh-" + k, label, (i) => { const v = pd(i.value); if (v > 1) { S.sheet[k] = v; S.sheet.touched = true; buildPage(); } }); inp.value = fd(S.sheet[k]); return field(label, inp, "in"); };
      const dk = el("input", { type: "checkbox", id: "hd-deck", ...(S.sheet.deck ? { checked: "" } : {}) });
      dk.onchange = () => { S.sheet.deck = dk.checked; buildPage(); };
      const over = nest.sheets.filter((s) => s.over), ok = nest.sheets.filter((s) => !s.over);
      const dims = (s) => s.over ? [Math.max(nest.SW, ...s.items.map((t) => t.w)), Math.max(nest.SH, ...s.items.map((t) => t.h))] : [nest.SW, nest.SH];
      const out = el("div", {},
        el("div", { class: "row hd-sheetbar" }, sz("len", "Sheet length"), sz("wid", "Sheet width"), el("label", { class: "hd-chk" }, dk, el("span", {}, "Include the deck")),
          el("span", { class: "grow" }), el("button", { type: "button", class: "p small", onclick: () => setView("export") }, "Next: export the files ▸")),
        el("p", { class: "mute" }, ok.length + " sheet" + (ok.length === 1 ? "" : "s") + " of " + fd(S.sheet.len) + " × " + fd(S.sheet.wid) + " " + unitName() + "."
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
          sh.cuts.forEach((sl) => svgEl("polygon", { points: sl.map((a) => a[0].toFixed(3) + "," + (h - a[1]).toFixed(3)).join(" "), class: "hd-cutout" }, svg));
          sh.slots.forEach((sl) => svgEl("polygon", { points: sl.map((a) => a[0].toFixed(3) + "," + (h - a[1]).toFixed(3)).join(" "), class: "hd-slot" }, svg));
          sh.holes.forEach((q2) => svgEl("circle", { cx: q2[0].toFixed(3), cy: (h - q2[1]).toFixed(3), r: Math.max(q2[2] / 2, w / 500).toFixed(3), class: "hd-hole" }, svg));
          sh.marks.forEach((m) => svgEl("line", { x1: m.a[0].toFixed(2), y1: (h - m.a[1]).toFixed(2), x2: m.b[0].toFixed(2), y2: (h - m.b[1]).toFixed(2), class: "hd-mark" }, svg));
          let cx = 0, cy = 0; sh.poly.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= sh.poly.length; cy /= sh.poly.length;
          const tx = svgEl("text", { x: cx.toFixed(1), y: (h - cy).toFixed(1), class: "hd-tx", "text-anchor": "middle", "font-size": Math.max(0.12, Math.min(2.2, h / 40)) }, svg);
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

    /* ---------- the Build stage: skin, seams and joinery ---------- */
    const mergeBuild = (b) => {                                           // designs saved before a setting existed get its default
      const d = HB.defaults(!!S.scale.on); b = b || {};
      Object.keys(d).forEach((k) => { if (!(k in b)) b[k] = d[k]; });
      b.bulk = Object.assign({}, d.bulk, b.bulk || {}); b.runnerSize = Object.assign({}, d.runnerSize, b.runnerSize || {});
      return b;
    };
    const hasKeelPanel = () => Math.max(...S.h.virt.map((s) => s[0][0])) > 0.125;
    function buildChanged() {
      S.build.touched = true; if (S.build.bsame) S.build.bt = S.build.t;
      commit(); syncBuild(); redraw();
      if (S.view === "panels" || S.view === "sheets" || S.view === "export") buildPage();
    }
    function makeBuildCards() {
      q.bsync = [];
      const lenField = (id, label, get, set) => {
        const inp = numField("b-" + id, label, (i) => { const v = pd(i.value); if (isFinite(v) && v > 0) { set(v); buildChanged(); } else syncBuild(); });
        q.bsync.push(() => { if (document.activeElement !== inp) inp.value = fdp(get()); });
        return { box: field(label, inp, "in"), inp };
      };
      const selField = (label, opts, get, set, id) => {
        const s = el("select", { "aria-label": label, id: "hd-b-" + id, onchange: () => { set(s.value); buildChanged(); } }, ...opts.map(([v, t]) => el("option", { value: v }, t)));
        q.bsync.push(() => { s.value = get(); });
        return { box: el("label", {}, label, s), sel: s };
      };
      const chk = (label, get, set, id) => {
        const c = el("input", { type: "checkbox", id: "hd-b-" + id, onchange: () => { set(c.checked); buildChanged(); } });
        q.bsync.push(() => { c.checked = !!get(); });
        return el("label", { class: "hd-chk" }, c, el("span", {}, label));
      };
      const B = () => S.build;
      /* 1. what it is made of */
      const mat = selField("Material", HB.MATERIALS.map((m) => [m.id, m.name]), () => B().mat, (v) => { B().mat = v; }, "mat");
      const tk = lenField("t", "Skin thickness", () => B().t, (v) => { B().t = v; });
      const bt = lenField("bt", "Bulkhead thickness", () => B().bt, (v) => { B().bt = v; });
      q.btInp = bt.inp;
      const same = chk("Bulkheads as thick as the skin", () => B().bsame, (v) => { B().bsame = v; }, "bsame");
      const bpos = selField("Bulkheads sit", [["centre", "centred on their station"], ["fwd", "forward face on the station"], ["aft", "aft face on the station"]], () => B().bpos, (v) => { B().bpos = v; }, "bpos");
      q.skinInfo = el("div", { class: "hd-ltotal" });
      const matCard = el("div", { class: "card hd-bcard" }, el("strong", {}, "Skin and bulkheads"),
        el("div", { class: "stack" }, mat.box, tk.box, same, bt.box, bpos.box, q.skinInfo,
          el("button", { type: "button", class: "p small", onclick: () => { S.water.load = estimateHull(S.h); commit(); syncPanel(); redraw(); toast("Boat weight set to about " + wt(S.water.load) + ": skin only, add fittings in the Float stage"); } }, "Use as the boat weight")),
        el("p", { class: "mute" }, "The hull lines are the outside of the skin. The 3D view shows the real skin thickness; bulkheads are cut to the inside of the skin."));
      /* 2. how each seam is joined */
      q.seamBox = el("div", { class: "hd-seams" });
      const allSel = el("select", { "aria-label": "Set every chine seam", onchange: () => { if (!allSel.value) return; B().seam.chine = allSel.value; B().over = {}; allSel.value = ""; buildChanged(); } },
        el("option", { value: "" }, "Set every chine seam to…"), ...HB.SEAM_METHODS.chine.map(([v, t]) => el("option", { value: v }, t)));
      const seamCard = el("div", { class: "card hd-bcard" }, el("strong", {}, "Seams and joinery"),
        el("p", { class: "mute" }, "How each edge is joined. Stitch and glue is the usual choice at full size; for a laser-cut model, finger joints and bulkhead tabs hold the shape without clamping."),
        allSel, q.seamBox, q.seamNote = el("p", { class: "mute" }));
      /* 3. stitch holes */
      const S_ = () => B().stitch;
      const dia = lenField("sdia", "Hole diameter", () => S_().dia, (v) => { S_().dia = v; });
      const pitch = lenField("spitch", "Spacing along the seam", () => S_().pitch, (v) => { S_().pitch = v; });
      const setb = lenField("sset", "Distance in from the edge", () => S_().setback, (v) => { S_().setback = v; });
      const marg = lenField("smar", "Keep clear of the ends by", () => S_().margin, (v) => { S_().margin = v; });
      const gap = lenField("sgap", "Row / pair gap", () => S_().gap, (v) => { S_().gap = v; });
      const pat = selField("Pattern", [["single", "Single row"], ["staggered", "Staggered (alternate rows)"], ["double", "Double row"], ["paired", "Pairs (a wire loop through two holes)"]], () => S_().pattern, (v) => { S_().pattern = v; }, "spat");
      const path = selField("Path of the holes", [["follow", "Follow the edge exactly"], ["smooth", "Smoothed (relaxes kinks at the stations)"]], () => S_().path, (v) => { S_().path = v; }, "spath");
      q.gapBox = gap.box;
      q.holeInfo = el("div", { class: "hd-ltotal" });
      const holeCard = el("div", { class: "card hd-bcard" }, el("strong", {}, "Stitch holes"),
        el("div", { class: "stack" }, pat.box, dia.box, pitch.box, setb.box, marg.box, q.gapBox, path.box,
          chk("Closer together near the ends, where the panels curve most", () => S_().tight, (v) => { S_().tight = v; }, "stight"), q.holeInfo),
        el("p", { class: "mute" }, "The holes of two panels that meet are placed at the same distances along the seam, so they line up when the panels are brought together."));
      /* 4. tabs and fingers */
      const T = () => B().tab;
      const tw = lenField("tw", "Tab width", () => T().width, (v) => { T().width = v; });
      const tp = lenField("tp", "Tab spacing", () => T().pitch, (v) => { T().pitch = v; });
      const tc = lenField("tc", "Clearance (slot over tab)", () => T().clear, (v) => { T().clear = v; });
      const fp = lenField("fp", "Finger length along the seam", () => B().finger.pitch, (v) => { B().finger.pitch = v; });
      const sw = lenField("sw", "Backing strip width", () => B().strip.width, (v) => { B().strip.width = v; });
      q.tabInfo = el("div", { class: "hd-ltotal" });
      const tabCard = el("div", { class: "card hd-bcard" }, el("strong", {}, "Tabs, fingers and strips"),
        el("div", { class: "stack" }, tw.box, tp.box, tc.box, fp.box, sw.box, q.tabInfo),
        el("p", { class: "mute" }, "Bulkhead tabs are as long as the skin is thick and pass through slots cut in the skin. Slots are as wide as the bulkhead is thick plus the clearance: set the clearance to suit your laser's kerf."));
      /* 5. the skeleton: a list of bulkheads */
      q.bulkBox = el("div", { class: "hd-bulks" });
      const bmode = selField("Bulkheads at", [["design", "the design's stations (BH 2 to 4 and extra frames)"], ["custom", "my own list"]], () => B().bulk.mode, (v) => { if (v === "custom" && !B().bulk.list.length) copyDesignBulkheads(); B().bulk.mode = v; }, "bmode");
      const btype = selField("Bulkhead shape", HB.FRAME_TYPES, () => B().bulk.type, (v) => { B().bulk.type = v; }, "btype");
      const rw = lenField("ribw", "Rib width (ring bulkheads)", () => B().bulk.ribw, (v) => { B().bulk.ribw = v; });
      q.evenN = numField("even-n", "How many bulkheads", () => {}); q.evenN.value = "8";
      q.bulkNote = el("p", { class: "mute" });
      const bulkCard = el("div", { class: "card hd-bcard" }, el("strong", {}, "Bulkheads"),
        el("p", { class: "mute" }, "A plate fills the whole section. A ring keeps only a rib round the edge: a closed ring (O) has a top bar, an open ring (U) is open at the top, like a skeleton. Every bulkhead is cut to the inside of the skin, with tabs if the seams say so."),
        el("div", { class: "stack" }, btype.box, rw.box, bmode.box),
        q.bulkBox,
        el("div", { class: "row hd-bulkact" },
          el("button", { type: "button", class: "p small", onclick: () => addBulkhead() }, "Add a bulkhead"),
          el("span", { class: "hd-fi", style: "flex:0 1 70px" }, q.evenN),
          el("button", { type: "button", class: "p small", onclick: () => { const n2 = Math.round(parseFloat(q.evenN.value)); if (n2 >= 1 && n2 <= 60) spaceBulkheads(n2); else err("Choose from 1 to 60 bulkheads."); } }, "Space evenly")), q.bulkNote);
      /* 6. runners: strips of wood along the inside of the skin, through notches in the bulkheads */
      q.runBox = el("div", { class: "hd-runs" });
      const rsw = lenField("rsw", "Strip width", () => B().runnerSize.w, (v) => { B().runnerSize.w = v; });
      const rsd = lenField("rsd", "Strip depth", () => B().runnerSize.d, (v) => { B().runnerSize.d = v; });
      const runCard = el("div", { class: "card hd-bcard" }, el("strong", {}, "Runners and notches"),
        el("p", { class: "mute" }, "Strips of wood that run the length of the boat along the inside of the skin: a keel runner, chine runners, a sheer clamp, or rails to mount things on later. Each bulkhead is notched so the strip passes through. The strips are listed with the parts as stock, not laid out on sheets."),
        el("div", { class: "stack" }, rsw.box, rsd.box),
        el("div", { class: "row hd-bulkact" },
          el("button", { type: "button", class: "p small", onclick: () => addRunner("c", 0) }, "+ Keel"),
          el("button", { type: "button", class: "p small", onclick: () => { for (let k = 1; k < S.h.n - 1; k++) addRunner("c", k, true); buildChanged(); } }, "+ All chines"),
          el("button", { type: "button", class: "p small", onclick: () => addRunner("c", S.h.n - 1) }, "+ Sheer clamp"),
          el("button", { type: "button", class: "p small", onclick: () => addRunner("p", 0) }, "+ On a panel")),
        q.runBox);
      return [matCard, seamCard, holeCard, tabCard, bulkCard, runCard];
    }
    /* ---- bulkhead list and runner list ---- */
    const spanZ = () => { const b = HC.bounds(S.h); return [b.minZ, b.maxZ]; };
    function copyDesignBulkheads() {
      S.build.bulk.list = HB.frameList(S.h, Object.assign({}, S.build, { bulk: Object.assign({}, S.build.bulk, { mode: "design" }) })).map((f) => ({ id: S.build.bulk.next++, z: Math.round(f.z * 1000) / 1000, type: null }));
    }
    function addBulkhead() {
      const B = S.build; if (B.bulk.mode !== "custom") { copyDesignBulkheads(); B.bulk.mode = "custom"; }
      const [z0, z1] = spanZ(), zs = [z0].concat(B.bulk.list.map((x) => x.z).sort((a, b) => a - b), [z1]);
      let best = 0, at = (z0 + z1) / 2; for (let i = 0; i + 1 < zs.length; i++) if (zs[i + 1] - zs[i] > best) { best = zs[i + 1] - zs[i]; at = (zs[i] + zs[i + 1]) / 2; }
      B.bulk.list.push({ id: B.bulk.next++, z: Math.round(at * 1000) / 1000, type: null }); buildChanged();
    }
    function spaceBulkheads(n2) {
      const B = S.build, [z0, z1] = spanZ(); B.bulk.mode = "custom";
      B.bulk.list = Array.from({ length: n2 }, (_, i) => ({ id: B.bulk.next++, z: Math.round((z0 + (i + 1) * (z1 - z0) / (n2 + 1)) * 1000) / 1000, type: null })); buildChanged();
    }
    function renderBulkheads() {
      if (q.bulkBox.contains(document.activeElement)) return;
      const B = S.build, rows = [];
      const parts = HB.frameList(S.h, B);
      if (B.bulk.mode === "custom") {
        B.bulk.list.slice().sort((a, b) => a.z - b.z).forEach((x, i) => {
          const z = numField("bz-" + x.id, "Station of bulkhead " + (i + 1), (inp) => { const v = pd(inp.value); if (isFinite(v) && v > 0) { x.z = v; buildChanged(); } else syncBuild(); }); z.value = fd(x.z);
          const ty = el("select", { "aria-label": "Shape of bulkhead " + (i + 1), onchange: () => { x.type = ty.value || null; buildChanged(); } }, el("option", { value: "" }, "as above"), ...HB.FRAME_TYPES.map(([v, t2]) => el("option", { value: v }, t2)));
          ty.value = x.type || "";
          rows.push(el("div", { class: "hd-brow" }, el("span", { class: "hd-bn" }, String(i + 1)), field("Station", z, "in"), ty, el("button", { type: "button", class: "l", "aria-label": "Remove bulkhead " + (i + 1), onclick: () => { B.bulk.list = B.bulk.list.filter((y) => y !== x); buildChanged(); } }, "✕")));
        });
        q.bulkNote.textContent = B.bulk.list.length + " bulkheads, stations measured from the stem. Bulkheads at the very ends of the hull are not made: the stem and transom plates do that job.";
      } else {
        parts.forEach((f) => rows.push(el("div", { class: "hd-brow ro" }, el("span", {}, f.name.replace(/ @.*/, "")), el("span", { class: "mute" }, "station " + fd(f.z) + " " + unitName()))));
        q.bulkNote.textContent = "These follow the stations you set in the Shape stage. Choose “my own list” to add as many as you like.";
      }
      q.bulkBox.replaceChildren(...rows);
    }
    const RUN_NAMES = (k, n2, kind) => kind === "c" ? (k === 0 ? "Keel" : k === n2 - 1 ? "Sheer" : "Chine " + k) : "Panel " + (k + 1);
    function addRunner(kind, k, quiet) {
      const B = S.build, sz = B.runnerSize, r = kind === "c" ? { id: B.bulk.next++, kind: "chine", k, w: sz.w, d: sz.d } : { id: B.bulk.next++, kind: "panel", k: Math.min(k, S.h.n - 2), f: 0.5, w: sz.w, d: sz.d };
      B.runners.push(r); if (!quiet) buildChanged();
    }
    function renderRunners() {
      if (q.runBox.contains(document.activeElement)) return;
      const B = S.build, n2 = S.h.n, rows = [];
      B.runners.forEach((r, i) => {
        const where = el("select", { "aria-label": "Where runner " + (i + 1) + " goes", onchange: () => { const v = where.value; r.kind = v[0] === "c" ? "chine" : "panel"; r.k = +v.slice(1); if (r.kind === "panel" && !(r.f > 0)) r.f = 0.5; buildChanged(); } },
          ...Array.from({ length: n2 }, (_, k) => el("option", { value: "c" + k }, "Along the " + RUN_NAMES(k, n2, "c").toLowerCase() + (k === 0 || k === n2 - 1 ? "" : " chine"))), ...Array.from({ length: n2 - 1 }, (_, k) => el("option", { value: "p" + k }, "On " + RUN_NAMES(k, n2, "p").toLowerCase())));
        where.value = (r.kind === "chine" ? "c" : "p") + r.k;
        const fld = (key, label, get, set) => { const inp = numField("r" + r.id + key, label, (e) => { const v = pd(e.value); if (isFinite(v) && v > 0) { set(v); buildChanged(); } else syncBuild(); }); inp.value = fdp(get()); return field(label, inp, "in"); };
        const pos = el("input", { type: "text", inputmode: "decimal", "aria-label": "Position across the panel, percent" }); pos.value = String(Math.round((r.f || 0.5) * 100)); pos.onchange = () => { const v = parseFloat(pos.value); if (v >= 5 && v <= 95) { r.f = v / 100; buildChanged(); } else syncBuild(); };
        rows.push(el("div", { class: "hd-rrow" }, el("div", { class: "row" }, where, el("button", { type: "button", class: "l", "aria-label": "Remove runner " + (i + 1), onclick: () => { B.runners = B.runners.filter((y) => y !== r); buildChanged(); } }, "✕")),
          el("div", { class: "row" }, fld("w", "Width", () => r.w, (v) => { r.w = v; }), fld("d", "Depth", () => r.d, (v) => { r.d = v; }), ...(r.kind === "panel" ? [el("label", { class: "hd-f" }, el("span", { class: "hd-fl" }, "Across the panel"), el("span", { class: "hd-fi" }, pos, el("span", { class: "hd-u" }, "%")))] : []))));
      });
      if (!rows.length) rows.push(el("p", { class: "mute" }, "No runners yet."));
      q.runBox.replaceChildren(...rows);
    }
    function renderSeams() {
      const B = S.build, n = S.h.n, keel = hasKeelPanel(), rows = [];
      const mk = (label, kind, get, set) => {
        const opts = HB.SEAM_METHODS[kind], s = el("select", { "aria-label": label + " seam", onchange: () => { set(s.value); buildChanged(); } }, ...opts.map(([v, t]) => el("option", { value: v }, t)));
        s.value = get(); return el("label", { class: "hd-seamrow" }, el("span", {}, label), s);
      };
      rows.push(mk("Keel line", "keel", () => B.seam.keel, (v) => { B.seam.keel = v; }));
      for (let k = 1; k <= n - 2; k++) rows.push(mk("Chine " + k, "chine", () => B.over["c" + k] || B.seam.chine, (v) => { B.over["c" + k] = v; }));
      rows.push(mk("Stem and transom", "ends", () => B.seam.ends, (v) => { B.seam.ends = v; }));
      rows.push(mk("Bulkheads", "frames", () => B.seam.frames, (v) => { B.seam.frames = v; }));
      q.seamBox.replaceChildren(...rows);
      const notes = [];
      if (B.seam.keel === "finger" && !keel) notes.push("Finger joints on the keel line need a keel panel (a wider keel); the two halves are stitched instead.");
      if (B.seam.frames === "tab" && !(B.t > 0)) notes.push("Tabs need a skin thickness above zero.");
      q.seamNote.textContent = notes.join(" ");
    }
    function syncBuild() {
      if (!q.bsync) return;
      const B = S.build; if (B.bsame) B.bt = B.t;
      q.bsync.forEach((f) => f());
      q.btInp.disabled = !!B.bsame;
      q.gapBox.hidden = B.stitch.pattern === "single";
      renderSeams(); renderBulkheads(); renderRunners();
      const kg = HB.skinWeightLb(S.h, B);
      q.skinInfo.textContent = "Skin weighs about " + wt(kg) + " (area × thickness × density, plus 35% for frames and glue).";
      const parts = HB.patterns(S.h, B), sm = HB.summary(parts);
      q.holeInfo.textContent = sm.holes ? sm.holes + " stitch holes in the whole boat." : "No seam is set to stitch and glue, so there are no holes.";
      q.tabInfo.textContent = (sm.tabs ? sm.tabs + " bulkhead tabs and " + sm.slots + " slots. " : "") + (parts.some((p) => p.kind === "strip") ? "Backing strips are listed with the parts." : "");
      q.bulkNote.textContent += sm.notches ? " " + sm.notches + " runner notches in all." : "";
    }
    const nestOpts = () => ({ sheetLen: S.sheet.len, sheetWid: S.sheet.wid, deck: S.sheet.deck, gap: S.scale.on ? 0.08 : 0.25, scarf: S.scale.on ? 0.5 : 3 });
    const seamName = (k) => k === "keel" ? "keel" : k === "stem" ? "stem" : k === "transom" ? "transom" : "chine " + k.slice(1);
    const METHOD_TXT = { stitch: "stitched", finger: "finger joint", butt: "butt + strip", glue: "glued", tab: "tabbed" };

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
          const rec = { id: id || uid(), name: S.name, info: S.h.info || "", at: new Date().toISOString(), text, loads: S.loads, hullW: S.water.load, auto: S.water.auto, scale: S.scale, build: S.build };
          if (i >= 0) a[i] = rec; else a.push(rec);
          id = rec.id; return a;
        });
        S.saveId = id; commit(); toast("Saved “" + S.name + "” in HomeDrop"); libLoad();
      } catch { /* mutate already showed the error */ }
    }
    function setScaleMode(on) {
      if (S.scale.on === on) return;
      setScaleState({ on }); savePrefs(); renderPalette(); renderLoads(); syncPanel(); commit(); redraw();
      toast(on ? "Scale model mode: parts in real sizes and grams" : "Full-size mode");
    }
    function convertScale(f) {                                              // the same boat at another size: lengths x f, weights x f cubed
      if (!(f > 0) || f === 1) return;
      const f3 = f ** 3;
      HC.scale(S.h, f);
      S.loads.forEach((l) => { l.x *= f; l.y *= f; l.z *= f; if (!LOAD_TYPES[l.type].abs) l.w *= f3; });      // real parts keep their real weight
      S.water.load *= f3; S.water.wl *= f; S.sel = null;
      for (const k of ["section", "profile", "plan"]) S.vp[k] = { z: 1, pu: 0, pv: 0 };
      S.loads.forEach((l) => { clampLoad(l); if (l.ymode !== "manual") l.y = r2(autoY(l)); });
      commit(); syncPanel(); renderLoads(); redraw();
      toast(f < 1 ? "Hull is now a 1:" + S.scale.ratio + " model" : "Hull is full size again", "Undo", () => restore(S.pos - 1));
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
        el("button", { type: "button", class: "p small", onclick: () => { try { setHull(HC.parse(r.text), r.name, r.id, { loads: r.loads, hullW: r.hullW, auto: r.auto, scale: r.scale, build: r.build }); S.showLib = false; renderLib(); } catch (e) { err(e.message); } } }, "Open"),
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
          el("button", { type: "button", class: "p small", onclick: () => { const h = HC.starter(); if (S.scale.on) HC.scale(h, 1 / S.scale.ratio); setHull(h, S.scale.on ? "Skiff 1:" + S.scale.ratio : "Skiff"); toast(S.scale.on ? "New starter hull at 1:" + S.scale.ratio : "New starter hull"); } }, "New"),
          el("button", { type: "button", class: "p small", onclick: () => pick.click() }, "Open .hul file"),
          el("button", { type: "button", class: "p small", onclick: () => { S.showLib = !S.showLib; if (S.showLib) libLoad(); else renderLib(); } }, "Saved designs"),
          el("button", { type: "button", class: "p small", onclick: saveToHome }, "Save to HomeDrop"),
          q.modeSeg = el("div", { class: "seg hd-mode", role: "radiogroup", "aria-label": "Size of the boat" },
            q.modeFull = el("button", { type: "button", role: "radio", class: "segb", onclick: () => setScaleMode(false) }, "Full size"),
            q.modeScale = el("button", { type: "button", role: "radio", class: "segb", onclick: () => setScaleMode(true) }, "Scale model")), pick));
      q.lib = el("div", { class: "card hd-lib", hidden: "" });

      // view buttons (with live thumbnails for the four main views)
      const tabs = el("div", { class: "hd-tabs", role: "tablist" });
      VIEWS.forEach(([v, label]) => {
        const cv = el("canvas", { "aria-hidden": "true" }); q.thumb[v] = cv;
        tabs.append(el("button", { type: "button", role: "tab", class: "hd-tab", "data-v": v, onclick: () => setView(v) }, cv, el("span", {}, label)));
      });
      PAGES.filter(([v]) => v !== "about").forEach(([v, label]) => tabs.append(el("button", { type: "button", role: "tab", class: "hd-tab page", "data-v": v, onclick: () => setView(v) }, el("span", {}, label))));
      q.tabs = tabs; q.vbtn = {}; tabs.querySelectorAll(".hd-tab").forEach((b) => { q.vbtn[b.dataset.v] = b; });
      q.stageBar = el("div", { class: "hd-stages", role: "tablist", "aria-label": "Stage of the work" },
        ...STAGES.map((st, i) => el("button", { type: "button", role: "tab", class: "hd-stb", "data-s": st.id, title: st.sub, onclick: () => setStage(st.id) }, el("b", {}, String(i + 1)), el("span", {}, st.label), el("em", {}, st.sub))),
        el("span", { class: "grow" }),
        q.histBtn = el("button", { type: "button", class: "hd-stb hist", onclick: () => setView("about") }, el("span", {}, "History")));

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
      const stage = el("div", { class: "hd-stage" }, q.stageBar, tabs, q.bhRow, q.view, q.hint, q.sel);

      // side
      q.chines = el("select", { "aria-label": "Number of chines", onchange: () => { HC.setChines(S.h, +q.chines.value); S.sel = null; commit(); syncPanel(); redraw(); } });
      for (let n = HC.MINN; n <= HC.MAXN; n++) q.chines.append(el("option", { value: String(n) }, n + (n === 2 ? " (a V or flat bottom)" : " chines")));
      q.units = el("select", { "aria-label": "Units to show", onchange: () => { S.units = q.units.value; S.pref[S.scale.on ? "scale" : "full"].units = S.units; savePrefs(); syncPanel(); redraw(); } },
        el("option", { value: "dec" }, "inches (decimal)"), el("option", { value: "eighths" }, "inches and eighths"), el("option", { value: "mm" }, "millimetres"), el("option", { value: "cm" }, "centimetres"));
      q.wunits = el("select", { "aria-label": "Weight units", onchange: () => { S.wunit = q.wunits.value; S.pref[S.scale.on ? "scale" : "full"].wunit = S.wunit; savePrefs(); syncPanel(); redraw(); } },
        el("option", { value: "lb" }, "pounds"), el("option", { value: "oz" }, "ounces"), el("option", { value: "kg" }, "kilograms"), el("option", { value: "g" }, "grams"));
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
          el("label", {}, "Show lengths as", q.units), el("label", {}, "Show weights as", q.wunits),
          el("div", { class: "hd-sub" }, "Bulkhead stations (distance from the stem)"), stationFields,
          el("label", { class: "hd-chk" }, q.lock, el("span", {}, "Lock stations (stop fore/aft moves)")),
          el("label", { class: "hd-chk" }, q.autospline, el("span", {}, "Fair the in-between sections automatically")),
          el("div", { class: "row" }, field("Length overall", q.loa, "in"), el("button", { type: "button", class: "p small", onclick: () => {
            const v = pd(q.loa.value); if (!(v > 0)) { err("Type the length you want, then press Rescale."); return; }
            HC.rescaleLOA(S.h, v); commit(); syncPanel(); redraw(); toast("Boat rescaled to " + fd(v) + " " + unitName()); } }, "Rescale"))));

      q.wmode = el("select", { "aria-label": "How to set the water", onchange: () => { S.water.mode = q.wmode.value; syncPanel(); redraw(); } },
        el("option", { value: "load" }, "From the weights (it floats)"), el("option", { value: "wl" }, "From a waterline height"));
      q.wload = numField("wload", "Total weight", (i) => { const v = parseFloat(i.value); const lb = wOut(i.value); if (isFinite(lb)) { S.water.load = lb; commit(); } syncPanel(); redraw(); });
      q.wwl = numField("wwl", "Waterline height", (i) => { const v = pd(i.value); if (isFinite(v)) S.water.wl = v; syncPanel(); redraw(); });
      const slider = (k, min, max, label) => { const inp = numField("w" + k, label, (i) => { const v = parseFloat(i.value); if (isFinite(v)) S.water[k] = HC.clamp(v, min, max); syncPanel(); redraw(); }); q["w" + k] = inp; return inp; };
      const rangeFor = (k, min, max, label) => { const r = el("input", { type: "range", min: String(min), max: String(max), step: "1", "aria-label": label }); r.value = String(S.water[k]); r.oninput = () => { S.water[k] = +r.value; q["w" + k].value = r.value; redraw(); }; q["r" + k] = r; return r; };
      q.loadUnit = el("span", { class: "hd-u" }); q.unitName.push(q.loadUnit);
      q.loadRow = el("label", { class: "hd-f" }, el("span", { class: "hd-fl" }, "Boat weight (empty hull + fixed gear)"), el("span", { class: "hd-fi" }, q.wload, q.loadUnit));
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
        el("p", { class: "mute" }, "The empty boat's weight is treated as acting at the middle of the hull's volume; the weights you place add to it. The boat is shown where its centre of buoyancy (B) sits under its centre of gravity (G). The first guess for the empty weight comes from the panel area: change it to your own figure. An estimate for design work, not a stability certificate."));
      q.autoBox = el("input", { type: "checkbox", id: "hd-auto-trim", onchange: () => { S.water.auto = q.autoBox.checked; if (!S.water.auto) { S.water.heel = Math.round(S.ang.heel); S.water.pitch = Math.round(S.ang.pitch); } commit(); syncPanel(); redraw(); } });
      q.pal = el("div", { class: "hd-palwrap" });
      q.loadList = el("div", { class: "hd-loads" }); q.loadEmpty = el("p", { class: "mute" }, "Nothing on board yet."); q.loadTotal = el("div", { class: "hd-ltotal" });
      q.ratio = numField("ratio", "Scale ratio", (i) => { const v = parseFloat(i.value); if (v >= 1 && v <= 1000) { S.scale.ratio = v; commit(); } syncPanel(); redraw(); });
      q.proto = numField("proto", "Prototype displacement", (i) => { const v = parseFloat(i.value); S.scale.proto = isFinite(v) && v > 0 ? (metric() ? v / 0.45359237 : v) : 0; commit(); syncPanel(); redraw(); });
      q.protoUnit = el("span", { class: "hd-u" });
      const scaleCard = el("div", { class: "card hd-scale" }, el("strong", {}, "Scale model"),
        el("p", { class: "mute" }, "This design is the model. Set the ratio and it shows the full-size boat it stands for. Weights scale with the cube of the ratio, speeds with its square root."),
        el("div", { class: "stack" },
          el("div", { class: "row" }, el("span", { class: "hd-fl" }, "Scale 1 :"), el("span", { class: "hd-fi", style: "flex:0 1 90px" }, q.ratio)),
          el("label", { class: "hd-f" }, el("span", { class: "hd-fl" }, "Prototype displacement (optional)"), el("span", { class: "hd-fi" }, q.proto, q.protoUnit)),
          el("div", { class: "row" },
            q.shrinkBtn = el("button", { type: "button", class: "p small", onclick: () => convertScale(1 / S.scale.ratio) }, "Shrink to 1:N"),
            q.growBtn = el("button", { type: "button", class: "p small", onclick: () => { convertScale(S.scale.ratio); setScaleMode(false); } }, "Enlarge to full size")),
          el("p", { class: "mute" }, "Shrink / Enlarge change the hull and its weights by the ratio in one step (real parts keep their own weight). Give the real boat's displacement and the readouts say what the model should weigh, and how much ballast to add.")));
      const weightsCard = el("div", { class: "card hd-weights" }, el("strong", {}, "Weights on board"),
        el("p", { class: "mute" }, "Drag one onto the drawing (plan, profile, section or 3D), or tap it to add it. Then drag it around, or pick a place from its list."),
        q.pal, q.loadEmpty, q.loadList, q.loadTotal,
        el("label", { class: "hd-chk" }, q.autoBox, el("span", {}, "Let the boat settle: heel and trim come from the weights")));
      q.info = el("input", { type: "text", maxlength: "80", "aria-label": "Description" }); q.designer = el("input", { type: "text", maxlength: "60", "aria-label": "Designer" });
      q.email = el("input", { type: "text", maxlength: "80", "aria-label": "Email" }); q.date = el("input", { type: "text", maxlength: "20", "aria-label": "Date" });
      [["info", "info"], ["designer", "designer"], ["email", "email"], ["date", "date"]].forEach(([k, f]) => q[k].addEventListener("change", () => { S.h[f] = q[k].value; commit(); }));
      const infoCard = el("div", { class: "card" }, el("strong", {}, "About this design"), el("div", { class: "stack" },
        el("label", {}, "Description", q.info), el("label", {}, "Designer", q.designer), el("label", {}, "Email", q.email), el("label", {}, "Date", q.date)));
      const foldCard = (card, open) => {                                   // a card whose title folds it, so the floating panel stays short
        const d = el("details", { class: "card hd-dcard" }); if (open) d.open = true;
        const sm = el("summary", {}); sm.append(card.firstChild); d.append(sm); while (card.firstChild) d.append(card.firstChild); return d;
      };
      q.cards = [];
      const addCard = (card, open, stage, cond) => { const d = foldCard(card, open); q.cards.push({ el: d, stage, cond }); return d; };
      const bc = makeBuildCards();
      q.scaleCardEl = addCard(scaleCard, true, "float", () => S.scale.on);
      addCard(weightsCard, true, "float"); addCard(waterCard, true, "float");
      addCard(hullCard, true, "shape"); addCard(infoCard, false, "shape");
      bc.forEach((c, i) => addCard(c, [true, true, false, false, true, false][i], "build"));   // the rest stay folded until you want them
      q.sideEl = el("div", { class: "hd-side" }, ...q.cards.map((c) => c.el));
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
      /* the construction view's own controls: the skin, runners, end plates, labels */
      const skinBtn = (v, label) => el("button", { type: "button", role: "radio", class: "segb", "data-k": v, onclick: () => { S.cons.skin = v; syncCons(); redraw(); } }, label);
      const consChk = (k, label) => el("label", { class: "hd-chk" }, el("input", { type: "checkbox", "data-k": k, onchange: (e) => { S.cons[k] = e.target.checked; redraw(); } }), el("span", {}, label));
      q.consBar = el("div", { class: "card hd-lightbar hd-consbar", hidden: "" }, el("strong", {}, "Skeleton"),
        el("div", { class: "row" }, el("span", { class: "hd-fl" }, "Skin"), q.skinSeg = el("div", { class: "seg", role: "radiogroup", "aria-label": "Skin" }, skinBtn("off", "Off"), skinBtn("ghost", "See-through"), skinBtn("solid", "Solid")),
          consChk("runners", "Runners"), consChk("ends", "Stem and transom"), consChk("labels", "Labels")));
      q.view.append(q.cam3, q.lightRow, q.consBar);                          // over the drawing on wide screens, below it on narrow ones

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
      q.lightRow.hidden = !(S.light.on && S.view === "3d"); if (q.consBar) q.consBar.hidden = S.view !== "frame";
      (q.lightSliders || []).forEach(([r, k, show]) => { r.value = String(S.light[k]); show(); });
    }
    function syncCons() {
      if (!q.consBar) return;
      q.skinSeg.querySelectorAll(".segb").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.k === S.cons.skin)));
      q.consBar.querySelectorAll("input[data-k]").forEach((c) => { c.checked = !!S.cons[c.dataset.k]; });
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
      if (!S.spin || !root.isConnected || !is3d(S.view)) { S.spin = false; return; }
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
    function stageOf(v) {
      if (v === "about") return "help";
      const cur = STAGES.find((s) => s.id === S.stage);
      if (cur && cur.views.includes(v)) return cur.id;
      return (STAGES.find((s) => s.views.includes(v)) || STAGES[0]).id;
    }
    function setStage(id) {
      const st = STAGES.find((s) => s.id === id) || STAGES[0];
      setView(st.views.includes(S.lastView[st.id]) ? S.lastView[st.id] : st.views[0], st.id);
    }
    /* each stage shows only its own cards */
    function syncCards() {
      let any = false;
      (q.cards || []).forEach((c) => { const on = c.stage === S.stage && (!c.cond || c.cond()); c.el.hidden = !on; any = any || on; });
      q.sideEl.hidden = !any;
    }
    function setView(v, stage) {
      S.view = v; S.spin = false; S.stage = stage || stageOf(v);
      if (S.stage !== "help") S.lastView[S.stage] = v;
      const page = PAGES.some(([p]) => p === v), st = STAGES.find((s) => s.id === S.stage);
      q.main.hidden = page; q.page.hidden = !page; q.cam3.hidden = !is3d(v);
      q.tabs.hidden = !st;
      if (st) { Object.entries(q.vbtn).forEach(([k, b]) => { b.hidden = !st.views.includes(k); }); st.views.forEach((k) => q.tabs.append(q.vbtn[k])); }
      q.stageBar.querySelectorAll(".hd-stb[data-s]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.s === S.stage)));
      q.histBtn.setAttribute("aria-selected", String(S.stage === "help"));
      syncCards();
      (page ? q.grid : q.view).append(q.sideEl);                   // controls hover over the drawing; beside the page on the table pages
      q.fold.hidden = page || q.sideEl.hidden; q.view.classList.toggle("float", !page && !q.sideEl.hidden); syncLight(); syncFold(); syncCons();
      q.bhRow.hidden = v !== "section";
      q.hint.textContent = HINT[v];
      root.querySelectorAll(".hd-tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === v)));
      if (page) { q.sel.hidden = true; buildPage(); } else redraw();
      try { localStorage.setItem("hd.hull.view", v); localStorage.setItem("hd.hull.stage", S.stage); } catch { /* private mode */ }
    }

    /* ---------- start ---------- */
    build(); renderPalette();
    let start = null;
    try { const pf = JSON.parse(localStorage.getItem("hd.hull.prefs") || "null"); if (pf && pf.pref) { S.pref = pf.pref; S.units = pf.units || S.units; S.wunit = pf.wunit || S.wunit; } } catch { /* no saved units */ }
    try {
      const d = JSON.parse(localStorage.getItem("hd.hull.draft") || "null");
      if (d && d.text) start = { h: HC.parse(d.text), name: d.name, id: d.id, extra: { loads: d.loads, hullW: d.hullW, auto: d.auto, scale: d.scale, build: d.build } };
    } catch { /* no draft */ }
    if (start) setHull(start.h, start.name, start.id, start.extra); else setHull(S.h, S.name);
    let v0 = "section"; try { v0 = localStorage.getItem("hd.hull.view") || "section"; } catch { /* ignore */ }
    if (v0 === "patterns") v0 = "panels";
    let s0 = null; try { s0 = localStorage.getItem("hd.hull.stage"); } catch { /* ignore */ }
    setView(VIEWS.concat(PAGES).some(([v]) => v === v0) ? v0 : "section", STAGES.some((s) => s.id === s0 && s.views.includes(v0)) ? s0 : undefined);
    const ro = new ResizeObserver(() => redraw()); ro.observe(q.main);
    q.thumbs = Object.values(q.thumb); q.thumbs.forEach((t) => ro.observe(t));
    const onKeyGlobal = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && root.contains(document.activeElement) && document.activeElement.tagName !== "INPUT") { e.preventDefault(); restore(S.pos + (e.shiftKey ? 1 : -1)); } };
    document.addEventListener("keydown", onKeyGlobal);
    return { destroy() { ro.disconnect(); document.removeEventListener("keydown", onKeyGlobal); S.spin = false; }, state: S };
  }
  window.HullDesigner = { mount };
})();

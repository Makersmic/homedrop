"use strict";
/* Apps tab: a shelf of small tools that live inside HomeDrop. To add one, add an object to APPS below and put its
   files in www/apps/. An app's `scripts` load the first time it is opened; its `mount(root, {back})` fills the page
   and returns {destroy()}. Uses el/show from app.js. */
const APPS = [
  {
    id: "hulls", title: "Hull Designer", tag: "Boat building",
    blurb: "Design a hard-chine plywood boat: drag the chines in section, side, plan and 3D views, see how it floats, and get flat patterns and sheet layouts.",
    credit: "A web version of Hulls by Gregg Carlson (Carlson Design). Opens and saves his .hul files.",
    scripts: ["apps/hulls-core.js", "apps/hulls-build.js", "apps/hulls.js"], styles: ["apps/hulls.css"], mount: (root, o) => window.HullDesigner.mount(root, o),
    cover: '<svg viewBox="0 0 200 120" aria-hidden="true"><path d="M14 56h172l-22 40H48z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M14 56l34 40M186 56L164 96M60 56l14 40M100 56v40M140 56l-14 40" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M100 56V16l36 30z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>',
  },
];
const appState = { open: null, inst: null };
const loaded = {};
function loadAsset(src) {                       // load a script or stylesheet once
  if (loaded[src]) return loaded[src];
  return loaded[src] = new Promise((ok, bad) => {
    const css = src.endsWith(".css");
    const n = el(css ? "link" : "script", css ? { rel: "stylesheet", href: src } : { src });
    n.onload = () => ok(); n.onerror = () => { delete loaded[src]; bad(new Error("Could not load " + src)); };
    document.head.append(n);
  });
}
function closeApp() {
  if (appState.inst && appState.inst.destroy) appState.inst.destroy();
  appState.open = null; appState.inst = null;
  if (location.hash.startsWith("#apps/")) history.replaceState(null, "", "#apps");
  renderApps();
}
async function openApp(id) {
  const app = APPS.find((a) => a.id === id); if (!app) return renderApps();
  const root = $("#t-apps");
  root.replaceChildren(el("div", { class: "card" }, el("strong", {}, app.title), el("p", { class: "mute" }, "Loading…")));
  try {
    await Promise.all([...(app.styles || []), ...app.scripts.filter((s) => s.endsWith(".css"))].map(loadAsset));
    for (const s of app.scripts) await loadAsset(s);          // in order: the first is the library the second needs
  } catch (e) { err(e.message); return renderApps(); }
  if (appState.inst && appState.inst.destroy) appState.inst.destroy();
  appState.open = id;
  const host = el("div", { class: "app-host" });
  root.replaceChildren(host);
  appState.inst = app.mount(host, { back: closeApp });
  try { history.replaceState(null, "", "#apps/" + id); } catch { /* ignore */ }
}
function renderApps() {
  const root = $("#t-apps");
  if (appState.open && root.querySelector(".app-host")) return;          // coming back to a tab that is already showing an app
  const want = (location.hash.match(/^#apps\/(\w+)/) || [])[1];
  if (want && !appState.open && APPS.some((a) => a.id === want)) return openApp(want);
  root.replaceChildren(
    el("div", { class: "card" }, el("strong", {}, "Apps"), el("p", { class: "mute" }, "Small tools that run inside HomeDrop. They work on this computer and save to your HomeDrop, so everyone at home can use them.")),
    el("div", { class: "app-grid" }, ...APPS.map((a) => {
      const cover = el("div", { class: "cover", "aria-hidden": "true" }); cover.innerHTML = a.cover;   // our own static SVG
      return el("button", { type: "button", class: "app-card", onclick: () => openApp(a.id) }, cover,
        el("div", { class: "meta" }, el("span", { class: "tg" }, a.tag), el("h3", {}, a.title), el("p", {}, a.blurb), a.credit ? el("p", { class: "cr" }, a.credit) : ""));
    })));
}

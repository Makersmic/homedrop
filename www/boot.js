"use strict";
/* Start-up: pick the first screen, handle deep links, run the clocks. */
(function () {
  const h = location.hash.slice(1);
  let start = "today";
  try { if (localStorage.tab) start = localStorage.tab; } catch {}
  if (TABS.some(t => t[0] === h)) start = h;
  if (/^apps\//.test(h)) start = "apps";          // e.g. #apps/hulls opens that app
  show(TABS.some(t => t[0] === start) ? start : "today");
  if (h === "kiosk") enterKiosk();       // e.g. http://homedrop/#kiosk on a wall tablet
  if (h === "frame") startFrame();       // e.g. http://homedrop/#frame for a photo frame
  setInterval(() => {
    const c = $("#tclock"); if (c) c.textContent = clockText();
    if (!$("#frame").hidden) $("#fclock").textContent = clockText();
  }, 1000);
  setInterval(stats, 60000);
})();

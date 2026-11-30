/* Project Map sample data. The installer copies this to data.js the first time (data.js is yours and is not in git).
   Edit data.js to describe your own projects: one T(...) line per task. Dates are relative to today here so the sample always
   looks current; use real dates ("2026-03-01") in your own file. See gantt/README.md. */
(function () {
  const day = 864e5;
  const iso = (n) => new Date(Date.now() + n * day).toISOString().slice(0, 10);
  const AS_OF = iso(0);
  const AXIS = { start: iso(-75), end: iso(60) };

  const PROJECTS = [
    { id: "home", name: "House", sub: "Repairs and upgrades" },
    { id: "side", name: "Side projects", sub: "Things I build for fun" },
  ];

  /* Things somebody must do before several tasks can move. Referenced by key from a task's `need` list. */
  const BLOCKERS = {
    permit: { who: "Me", title: "Get the permit approved", detail: "Waiting on the city office; usually two weeks." },
  };

  const T = (id, proj, grp, name, start, end, status, o = {}) => Object.assign({ id, proj, grp, name, start, end, status }, o);
  const TASKS = [
    T("h-roof", "home", "Finished", "Replace the shed roof", iso(-70), iso(-48), "done", { pct: 100, proven: 100, note: "Passed the first big rain." }),
    T("h-gutter", "home", "Finished", "Clean the gutters", iso(-40), iso(-39), "done", { pct: 100 }),
    T("h-deck", "home", "In progress", "Rebuild the back deck", iso(-30), iso(10), "active", { pct: 55, last: iso(-2), need: [{ t: "Buy the remaining boards", who: "Me" }, { t: "Rent the nail gun", who: "Me" }], note: "Frame is done; decking goes on next." }),
    T("h-fence", "home", "Planned", "Build the side fence", iso(14), iso(35), "planned", { need: ["permit"] }),
    T("s-clock", "side", "Electronics", "Wall clock with a small display", iso(-50), iso(-5), "built", { pct: 100, proven: 40, note: "Works on the bench; not tried on the wall yet.", need: [{ t: "Mount it and run it for a week", who: "Me" }] }),
    T("s-app", "side", "Software", "Recipe organiser app", iso(-20), iso(-12), "blocked", { pct: 30, last: iso(-12), need: [{ t: "Decide how to store photos", who: "Me" }] }),
    T("s-idea", "side", "Ideas", "Garden watering reminder", iso(-8), iso(-8), "idea", { last: iso(-8) }),
  ];

  window.PROJECT_DATA = { owners: ["Me", "Partner"], asOf: AS_OF, axis: AXIS, projects: PROJECTS, blockers: BLOCKERS, tasks: TASKS };
})();

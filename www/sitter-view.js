"use strict";
/* The read-only Babysitter view, shared by HomeDrop (Edit / Sitter view) and the separate sitter link page.
   No dependencies: it builds its own elements. SitterView.render(root, data, { tick(id, done) }) */
(function () {
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) typeof v === "function" ? (e[k] = v) : e.setAttribute(k, v);
    kids.forEach((k) => e.append(k));
    return e;
  };
  const telHref = (n) => "tel:" + String(n).replace(/[^\d+]/g, "");
  const timeText = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  function render(root, s, opts = {}) {
    const g = (k) => s[k] || [], visit = s.visit || {}, out = [];

    const rows = [["when", "When"], ["where", "Where we are"], ["back", "Back by"], ["note", "Anything else tonight"]].filter(([k]) => visit[k]);
    if (rows.length) out.push(el("div", { class: "card" }, el("strong", {}, "This visit"), el("dl", { class: "sit-kv" }, ...rows.flatMap(([k, l]) => [el("dt", {}, l), el("dd", {}, visit[k])]))));

    if (g("checks").length) {
      const left = g("checks").filter((c) => !c.done).length;
      const ul = el("ul", { class: "list sit-checks" });
      g("checks").forEach((c) => ul.append(el("li", { class: c.done ? "done" : "" },
        el("label", { class: "sit-tick" }, el("input", { type: "checkbox", ...(c.done ? { checked: "" } : {}), ...(opts.tick ? {} : { disabled: "" }), "aria-label": c.text,
          onchange: (e) => opts.tick && opts.tick(c.id, e.target.checked) }), el("i", {})),
        el("div", { class: "grow" }, c.text, c.done && c.doneAt ? el("span", { class: "mute" }, "  · done " + timeText(c.doneAt)) : ""))));
      out.push(el("div", { class: "card sit-plan" }, el("div", { class: "row", style: "justify-content:space-between" }, el("strong", {}, "Tonight's checklist"), el("span", { class: "mute" }, left ? left + " to do" : "All done ✓")), ul));
    }

    if (g("numbers").length) out.push(el("div", { class: "card sit-emerg" }, el("strong", {}, "Emergency and contact numbers"),
      el("ul", { class: "list sit-nums" }, ...g("numbers").map((n) => el("li", {}, el("div", { class: "grow" }, n.label), el("a", { class: "tel", href: telHref(n.number) }, n.number))))));

    if (g("kids").length) {
      out.push(el("div", { class: "sit-sec" }, el("h3", {}, "The kids")));
      g("kids").forEach((k) => out.push(el("div", { class: "card kid" },
        el("strong", { style: "font-size:1.5rem" }, k.name + (k.age ? " · " + k.age : "")),
        k.bedtime ? el("div", { class: "sit-line" }, el("b", {}, "Bedtime "), k.bedtime) : "",
        k.medical ? el("div", { class: "sit-line sit-alert" }, el("b", {}, "Allergies / medicine "), k.medical) : "",
        k.notes ? el("div", { class: "sit-line" }, k.notes) : "")));
    }

    const list = (title, key, row) => {
      if (!g(key).length) return;
      out.push(el("div", { class: "card" }, el("strong", {}, title), el("ul", { class: "list sit-list" }, ...g(key).map((it, i) => el("li", {}, el("div", { class: "grow" }, ...row(it, i))))))); };
    list("House rules and routine", "rules", (it, i) => [el("b", { class: "sit-n" }, i + 1 + ". "), it.text]);
    list("Schedule", "times", (it) => [el("b", { class: "sit-t" }, it.time + "  "), it.what]);
    list("Meal plan", "meals", (it) => [el("b", { class: "sit-t" }, it.when + "  "), it.what]);
    list("Anything else", "extras", (it) => [el("b", {}, it.title + ": "), it.text]);

    if (!out.length) out.push(el("div", { class: "card" }, el("div", { class: "mute" }, "Nothing has been filled in yet.")));
    root.replaceChildren(...out);
  }
  window.SitterView = { render, el, telHref };
})();

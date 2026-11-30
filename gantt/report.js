/* The report panel (right side). Editorial frame, infographic details, editable lists, notes and a session log.
   app.js hands over a prepared `info` object; every edit goes through PMState.mutate. */
(function () {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  /* who can own a task: data.js says (owners: ["Me", "Partner", ...]); the chip colour follows the position in that list */
  const WHO = (window.PROJECT_DATA && window.PROJECT_DATA.owners) || ["Me", "Someone else"];
  const wc = (w) => "w" + (WHO.indexOf(w) >= 0 ? WHO.indexOf(w) % 4 : 9);
  const KINDS = {
    worked: { label: "Worked", mark: "✓" },
    failed: { label: "Didn't work", mark: "✕" },
    pitfall: { label: "Pitfall", mark: "!" },
    lesson: { label: "Lesson", mark: "★" },
  };
  const LISTS = {
    next: { title: "Next steps", hint: "Things that must happen to move this. Click any text to edit it.", empty: "Nothing outstanding. Add the next step if there is one.", add: "Add a next step…" },
    wait: { title: "Waiting on", hint: "Parts, answers, installs and people this is stuck behind.", empty: "Not waiting on anything. Add what you are waiting for.", add: "Add something you are waiting on…" },
    proof: { title: "Proof checks", hint: "What must be seen working on the real machine before it counts as proven.", empty: "No proof checks yet. List what would prove this works.", add: "Add a proof check…" },
  };
  let host, info, cb, lastWho = "Mike", reduce = matchMedia("(prefers-reduced-motion:reduce)");

  const ds = (d) => new Date(d + "T00:00:00Z").getTime();
  const nowStr = (ts) => { const d = new Date(ts); return d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ", " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); };
  const T = (s) => PMState.T(s, info.t.id);

  /* ---------- list model: derived (from data.js) + custom (added by you) ---------- */
  function listItems() {
    const ov = PMState.get(info.t.id), hide = ov.hide || [], txt = ov.txt || {}, add = ov.add || {};
    const out = { next: [], wait: [], proof: [] };
    info.needs.forEach((n) => {
      if (hide.includes(n.id)) return;
      out[n.key ? "wait" : "next"].push({ id: n.id, text: txt[n.id] != null ? txt[n.id] : n.title, who: n.who, detail: n.detail, done: PMState.isChk(n.id), derived: true });
    });
    Object.keys(out).forEach((k) => (add[k] || []).forEach((i) => out[k].push(Object.assign({ custom: true }, i))));
    return out;
  }
  const progress = (l) => { const all = [...l.next, ...l.wait, ...l.proof]; return { done: all.filter((i) => i.done).length, total: all.length }; };

  /* ---------- pieces ---------- */
  function ring(label, v, cls, sub) {
    const has = v != null;
    return `<div class="ring ${cls}"><div class="dial">
      <svg viewBox="0 0 80 80" aria-hidden="true"><circle class="tr" cx="40" cy="40" r="34"/><circle class="arc" cx="40" cy="40" r="34" style="--p:${has ? v : 0}"/></svg>
      <b ${has ? `data-count="${v}"` : ""}>${has ? "0" : "—"}<small>${has ? "%" : ""}</small></b></div>
      <span>${esc(label)}</span><em>${esc(sub || "")}</em></div>`;
  }

  function timeline() {
    const t = info.t, f = info.fmt, today = info.asOf;
    const pts = [];
    const add = (d, label, kind) => pts.push({ d, label, kind, ms: ds(d) });
    add(t.start, info.sched ? "Planned start" : "Started", "start");
    (t.ms || []).slice(-3).forEach(([d, l]) => add(d, l, "rel"));
    if (!info.sched && info.lastISO !== t.start && !(t.ms || []).some(([d]) => d === info.lastISO)) add(info.lastISO, t.status === "done" ? "Finished" : "Last activity", "last");
    if (!info.sched || ds(today) < ds(t.start)) add(today, "Today", "now");
    pts.sort((a, b) => a.ms - b.ms);
    const lo = pts[0].ms, hi = pts[pts.length - 1].ms, span = Math.max(1, hi - lo);
    const pos = (m) => 6 + ((m - lo) / span) * 88;
    const last = pts.find((p) => p.kind === "last") || [...pts].reverse().find((p) => p.kind !== "now");
    const now = pts.find((p) => p.kind === "now");
    const gap = last && now && info.idle > 0 && info.quiet ? `<i class="gapline" style="left:${pos(last.ms)}%;width:${pos(now.ms) - pos(last.ms)}%"><u>${info.idle}d quiet</u></i>` : "";
    const cols = ["var(--acc)", "var(--mustard)", "var(--teal)", "var(--plum)", "var(--sage)"];
    const dots = pts.map((p, i) => `<div class="tp ${p.kind} ${i % 2 ? "dn" : "up"}" style="left:${pos(p.ms)}%;--c:${cols[i % cols.length]};--i:${i}">
        <span class="lbl"><b>${esc(f(p.d))}</b>${esc(p.label)}</span><i class="pin">${p.kind === "rel" ? "★" : ""}</i></div>`).join("");
    const rel = (t.ms || []).length > 3 ? `<p class="reltxt">${(t.ms || []).map(([d, l]) => `${esc(f(d))}: ${esc(l)}`).join(" · ")}</p>` : "";
    return `<div class="tl"><div class="rail"><s></s>${gap}</div>${dots}</div>${rel}`;
  }

  function flowLinks(arr) {
    return arr.map((x) => `<button class="fl" data-go="${esc(x.id)}"><i class="sq s-${x.status}"></i>${esc(x.name)}</button>`).join("") || `<span class="none">—</span>`;
  }

  function listHtml(k, items) {
    const L = LISTS[k];
    const lis = items.map((i) => `<li class="${i.done ? "ok" : ""}" data-id="${esc(i.id)}" data-custom="${i.custom ? 1 : 0}">
        <label class="tick"><input type="checkbox" ${i.done ? "checked" : ""} aria-label="Done"><i></i></label>
        <span class="body"><span class="tx" contenteditable="true" spellcheck="true" role="textbox" aria-label="Edit text">${esc(i.text)}</span>${i.detail ? `<span class="d">${esc(i.detail)}</span>` : ""}</span>
        ${i.custom ? `<button class="who ${wc(i.who)}" data-who title="Click to change who owns this">${esc(i.who)}</button>` : `<span class="who ${wc(i.who)}">${esc(i.who)}</span>`}
        <button class="del" data-del aria-label="Remove">×</button></li>`).join("");
    return `<ul class="cl" data-list="${k}">${lis || `<li class="empty">${esc(L.empty)}</li>`}</ul>
      <form class="addrow" data-add="${k}"><input type="text" placeholder="${esc(L.add)}" aria-label="${esc(L.add)}" maxlength="400"><select aria-label="Owner">${WHO.map((w) => `<option ${w === lastWho ? "selected" : ""}>${w}</option>`).join("")}</select><button type="submit">Add</button></form>`;
  }

  function logHtml(ov) {
    const log = (ov.log || []).slice().sort((a, b) => b.ts - a.ts);
    const n = (k) => log.filter((e) => e.kind === k).length;
    const tally = Object.keys(KINDS).map((k) => `<span class="lg-${k}"><b>${n(k)}</b>${KINDS[k].label}</span>`).join("");
    const rows = log.map((e) => `<li class="lg lg-${e.kind}" data-id="${esc(e.id)}"><i class="mk">${KINDS[e.kind] ? KINDS[e.kind].mark : "·"}</i>
        <span class="body"><em>${esc(KINDS[e.kind] ? KINDS[e.kind].label : e.kind)} · ${esc(nowStr(e.ts))}${e.by ? " · " + esc(e.by) : ""}</em><span class="tx" contenteditable="true" spellcheck="true">${esc(e.text)}</span></span>
        <button class="del" data-del aria-label="Remove">×</button></li>`).join("");
    return `<div class="tally">${tally}</div>
      <form class="logform" data-log>
        <div class="kinds" role="radiogroup" aria-label="Kind">${Object.keys(KINDS).map((k, i) => `<label class="lg-${k}"><input type="radio" name="kind" value="${k}" ${i === 0 ? "checked" : ""}><span><i>${KINDS[k].mark}</i>${KINDS[k].label}</span></label>`).join("")}</div>
        <div class="row"><textarea rows="2" placeholder="What worked, what didn't, what bit us… (Ctrl+Enter to add)" aria-label="Session log entry" maxlength="2000"></textarea><button type="submit">Log it</button></div>
      </form>
      <ul class="logs">${rows || `<li class="empty">Nothing logged. These entries feed the yearly report.</li>`}</ul>`;
  }

  const IMG = /\.(png|jpe?g|gif|webp)$/i;
  const size = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  const furl = (task, name) => "files/" + encodeURIComponent(task) + "/" + encodeURIComponent(name);
  function fileRow(task, f, del) {
    const ext = (f.name.split(".").pop() || "").slice(0, 4);
    return `<li class="fi" data-id="${esc(f.id)}"><a class="th" href="${furl(task, f.name)}" target="_blank" rel="noopener">${IMG.test(f.name) ? `<img loading="lazy" src="${furl(task, f.name)}" alt="">` : `<b>${esc(ext || "file")}</b>`}</a>
      <span class="body"><a href="${furl(task, f.name)}" target="_blank" rel="noopener">${esc(f.name)}</a><em>${esc(size(f.size))} · ${esc(nowStr(f.ts))}</em></span>${del ? `<button class="del" data-del aria-label="Remove from list" title="Remove from this list (the file stays in the project folder)">×</button>` : ""}</li>`;
  }
  function filesHtml(ov) {
    const files = (ov.files || []).slice().sort((a, b) => b.ts - a.ts);
    const all = PMState.all().tasks;
    const others = [];
    (info.projTasks || []).forEach((p) => ((all[p.id] || {}).files || []).forEach((f) => others.push({ f, p })));
    others.sort((a, b) => b.f.ts - a.f.ts);
    const proj = others.length ? `<details class="pfiles"><summary>All ${esc(info.proj.name)} files <b>${others.length}</b></summary><ul class="files">${others.map(({ f, p }) => fileRow(p.id, f, false).replace('<span class="body">', `<span class="body"><button class="lnk2" data-go="${esc(p.id)}">${esc(p.name)}</button>`)).join("")}</ul></details>` : "";
    return `<div class="drop" data-drop tabindex="0" role="button" aria-label="Drop files here or press Enter to choose">
        <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 34V10M14 20l10-10 10 10M8 38h32" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="square"/></svg>
        <b>Drop files here</b><span>or click to choose. Saved in this project's folder under <code>attachments/${esc(info.t.id)}/</code> and listed here and under all ${esc(info.proj.name)} files.</span>
        <input type="file" multiple hidden></div><ul class="files up" data-uploads></ul>
      <ul class="files" data-files>${files.map((f) => fileRow(info.t.id, f, true)).join("")}</ul>${proj}`;
  }

  function notesHtml(ov) {
    const notes = (ov.notes || []).slice().sort((a, b) => b.ts - a.ts);
    const rows = notes.map((n) => `<li data-id="${esc(n.id)}"><em>${esc(nowStr(n.ts))}</em><span class="tx" contenteditable="true" spellcheck="true">${esc(n.text)}</span><button class="del" data-del aria-label="Remove">×</button></li>`).join("");
    return `<form class="noteform" data-note><textarea rows="3" placeholder="Notes, thoughts, ideas… (Ctrl+Enter to add)" aria-label="New note" maxlength="4000"></textarea><button type="submit">Add note</button></form>
      <ul class="notes">${rows}</ul>`;
  }


  function editHtml() {
    const t = info.t, sel = (k) => `<option value="${k}" ${t.status === k ? "selected" : ""}>${esc(info.STATUS[k].label)}</option>`;
    return `<form class="editform" data-edit>
      <label>Name<input name="name" value="${esc(t.name)}" maxlength="120" required></label>
      <div class="erow">
        <label>Status<select name="status">${info.statusKeys.map(sel).join("")}</select></label>
        <label>Start<input name="start" type="date" value="${esc(t.start)}"></label>
        <label>End<input name="end" type="date" value="${esc(t.end)}"></label>
      </div>
      <div class="erow place"><label>Move to position #<input name="num" type="number" min="1" max="${info.count}" value="${info.num}"></label>
        <button type="button" data-move>Move</button><span class="hint">Now #${info.num} of ${info.count}. Rows are numbered down the left of the chart; the item goes where that number is and joins its project and group.</span></div>
      <div class="ebtn"><button type="submit">Save changes</button>${t.user ? `<button type="button" class="danger" data-remove>Remove from the map</button>` : ""}</div>
    </form>`;
  }

  function html(animate) {
    const t = info.t, ov = PMState.get(t.id), L = listItems(), pr = progress(L), st = info.st;
    const summary = ov.note != null ? ov.note : t.note || "";
    const n = 1 + Object.keys(LISTS).length;
    let i = 0; const sec = (cls, inner, id) => `<section class="sec ${cls}" ${id ? `id="${id}"` : ""} style="--i:${i++}">${inner}</section>`;
    const h3 = (num, title, count) => `<h3><i>.${String(num).padStart(2, "0")}</i>${esc(title)}${count != null ? `<b>${count}</b>` : ""}</h3>`;
    const warns = [
      info.quiet ? `<div class="warn bad">Gone quiet: ${info.idle} days with no activity.</div>` : "",
      info.sched ? `<div class="warn mute">Not scheduled. The dashed bar shows sequence only, not a commitment.</div>` : "",
      t.status === "built" ? `<div class="warn teal">Built and released, but nobody has proven it on the real machine yet.</div>` : "",
    ].join("");
    const hasFlow = info.after.length || info.unlocks.length;
    const secs = [];
    secs.push(`<div class="hero" style="--i:0">
      <div class="kick"><span>${esc(info.proj.name)}</span><i>›</i><span>${esc(t.grp)}</span></div>
      <div class="big" aria-hidden="true">${String(info.index).padStart(2, "0")}</div>
      <h2>${esc(t.name)}</h2>
      <div class="stamps"><span class="pill s-${t.status}">${esc(st.label)}</span><span class="bars" aria-hidden="true"></span><span class="count">${String(info.index).padStart(2, "0")}/${String(info.total).padStart(2, "0")}</span></div>
    </div>`);
    i = 1;
    secs.push(sec("ringsec", `<div class="rings">${ring("Built", t.pct, "r-built", "released")}${ring("Proven", t.proven, "r-proven", "on the machine")}${ring("Checklists", pr.total ? Math.round((pr.done / pr.total) * 100) : null, "r-chk", pr.total ? `${pr.done} of ${pr.total} ticked` : "none yet")}</div>${warns}`));
    secs.push(sec("time", `${h3(0, "Timeline").replace(".00", "►")}${timeline()}`));
    secs.push(sec("sum", `<blockquote class="lead" contenteditable="true" spellcheck="true" data-summary data-ph="Add a summary of this item…">${esc(summary)}</blockquote>`));
    if (hasFlow) secs.push(sec("dark flow", `<div class="flowrow"><div><h4>Comes after</h4>${flowLinks(info.after)}</div><div class="arr" aria-hidden="true">→</div><div class="me"><h4>This</h4><b>${esc(t.name)}</b></div><div class="arr" aria-hidden="true">→</div><div><h4>Unblocks</h4>${flowLinks(info.unlocks)}</div></div>`));
    Object.keys(LISTS).forEach((k, idx) => {
      secs.push(sec(`lists l-${k} ${idx % 2 ? "alt" : ""}`, `${h3(idx + 1, LISTS[k].title, L[k].filter((x) => !x.done).length || "0")}<p class="hint">${esc(LISTS[k].hint)}</p>${listHtml(k, L[k])}`, "sec-" + k));
    });
    secs.push(sec("files-sec", `${h3(n, "Files", (ov.files || []).length)}${filesHtml(ov)}`));
    secs.push(sec("notes-sec", `${h3(n + 1, "Notes & thoughts", (ov.notes || []).length)}${notesHtml(ov)}`));
    secs.push(sec("log-sec dark", `${h3(n + 2, "Session log", (ov.log || []).length)}<p class="hint">What worked, what did not, and what to watch for next time. This is the raw material for the yearly report.</p>${logHtml(ov)}`));
    secs.push(sec("edit-sec", `<details><summary>Edit this item</summary>${editHtml()}</details>`));
    if ((t.src || []).length) secs.push(sec("srcs", `<h4>Where this came from</h4><ul class="src">${t.src.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`));
    return `<div class="rp rp-p-${esc(t.proj)} ${animate ? "" : "noanim"}" data-task="${esc(t.id)}">
      <div class="tools"><button data-expand aria-label="Expand to full width" title="Expand / shrink"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2h5v5M7 14H2V9M14 2L9 7M2 14l5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg></button><button data-close aria-label="Close">×</button></div>
      ${secs.join("")}</div>`;
  }

  /* ---------- animation helpers ---------- */
  function countUp(root) {
    root.querySelectorAll("[data-count]").forEach((el) => {
      const to = +el.dataset.count, small = el.querySelector("small"), node = el.firstChild;
      if (reduce.matches || el.closest(".noanim")) { node.nodeValue = to; return; }
      const t0 = performance.now(), dur = 900;
      (function step(now) { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); node.nodeValue = Math.round(to * e); if (p < 1) requestAnimationFrame(step); })(t0);
    });
  }
  function recount() {
    const L = listItems(), p = progress(L), el = host.querySelector(".r-chk");
    if (!el) return;
    const v = p.total ? Math.round((p.done / p.total) * 100) : null;
    el.querySelector(".arc").style.setProperty("--p", v == null ? 0 : v);
    el.querySelector("b").firstChild.nodeValue = v == null ? "—" : v;
    el.querySelector("small").textContent = v == null ? "" : "%";
    el.querySelector("em").textContent = p.total ? `${p.done} of ${p.total} ticked` : "none yet";
    Object.keys(LISTS).forEach((k) => { const b = host.querySelector(`#sec-${k} h3 b`); if (b) b.textContent = L[k].filter((x) => !x.done).length; });
  }

  /* ---------- render ---------- */
  function render(animate = true) {
    const keep = host.scrollTop;
    host.innerHTML = html(animate);
    host.hidden = false;
    countUp(host);
    if (!animate) host.scrollTop = keep; else host.scrollTop = 0;
  }
  function open(i, animate = true) { info = i; host.classList.toggle("wide", !!cb.wide()); render(animate); }
  const refresh = () => info && !host.hidden && render(false);

  /* ---------- events ---------- */
  const itemOf = (el) => el.closest("li[data-id]");
  function findList(el) { const ul = el.closest("ul.cl"); return ul && ul.dataset.list; }
  function editText(el) {
    const li = itemOf(el); if (!li) return;
    const id = li.dataset.id, text = el.textContent.replace(/\s+/g, " ").trim();
    const ul = li.closest("ul");
    if (ul.classList.contains("cl")) {
      const k = ul.dataset.list;
      if (!text) { el.textContent = el.dataset.orig; return; }
      if (text === el.dataset.orig) return;
      PMState.mutate((s) => {
        const o = T(s);
        if (li.dataset.custom === "1") { const it = ((o.add || {})[k] || []).find((x) => x.id === id); if (it) it.text = text; }
        else { o.txt = o.txt || {}; o.txt[id] = text; }
      });
    } else if (ul.classList.contains("notes")) {
      if (!text) { el.textContent = el.dataset.orig; return; }
      PMState.mutate((s) => { const n = (T(s).notes || []).find((x) => x.id === id); if (n) n.text = el.textContent.trim(); });
    } else if (ul.classList.contains("logs")) {
      if (!text) { el.textContent = el.dataset.orig; return; }
      PMState.mutate((s) => { const n = (T(s).log || []).find((x) => x.id === id); if (n) n.text = el.textContent.trim(); });
    }
  }

  function upload(file, taskId, list) {
    const li = document.createElement("li"); li.className = "fi busy";
    li.innerHTML = `<span class="th"><b>↑</b></span><span class="body"><span>${esc(file.name)}</span><i class="pbar"><u></u></i><em>Uploading…</em></span>`;
    list.prepend(li);
    const bar = li.querySelector("u"), msg = li.querySelector("em");
    const fail = (m) => { li.classList.add("bad"); msg.textContent = m; setTimeout(() => li.remove(), 6000); };
    if (PMState.mode === "browser") return fail("Files need the server. Run serve.py, then reload.");
    const x = new XMLHttpRequest();
    x.open("POST", "api/upload?task=" + encodeURIComponent(taskId) + "&name=" + encodeURIComponent(file.name));
    x.setRequestHeader("X-PM", "1");
    try { if (localStorage.pin) x.setRequestHeader("X-Pin", localStorage.pin); } catch (e) { /* ignore */ }
    x.upload.onprogress = (e) => { if (e.lengthComputable) bar.style.width = Math.round((e.loaded / e.total) * 100) + "%"; };
    x.onerror = () => fail("Upload failed. Is serve.py running?");
    x.onload = () => {
      let r = {}; try { r = JSON.parse(x.responseText); } catch (e) { /* */ }
      if (x.status !== 200) return fail(r.error || "Upload failed (" + x.status + ")");
      const entry = { id: PMState.uid(), name: r.name, size: r.size, ts: Date.now() };
      PMState.mutate((s) => { const o = PMState.T(s, taskId); (o.files = o.files || []).push(entry); });
      li.remove();
      if (info && info.t.id === taskId && !host.hidden) {
        const fl = host.querySelector("[data-files]");
        if (host.querySelector("[data-uploads] .fi.busy") && fl) fl.insertAdjacentHTML("afterbegin", fileRow(taskId, entry, true));
        else { const keep = host.scrollTop; render(false); host.scrollTop = keep; }
      }
    };
    x.send(file);
  }
  function takeFiles(files) {
    const list = host.querySelector("[data-uploads]"); if (!list) return;
    [...files].forEach((f) => { if (f.size > 0) upload(f, info.t.id, list); });
  }

  function init(opts) {
    host = opts.host; cb = opts;
    const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    host.addEventListener("dragover", (e) => { if (!hasFiles(e)) return; e.preventDefault(); const z = e.target.closest("[data-drop]"); host.classList.add("dragging"); host.querySelectorAll("[data-drop]").forEach((d) => d.classList.toggle("over", d === z)); });
    host.addEventListener("dragleave", (e) => { if (e.relatedTarget && host.contains(e.relatedTarget)) return; host.classList.remove("dragging"); host.querySelectorAll(".over").forEach((d) => d.classList.remove("over")); });
    host.addEventListener("drop", (e) => { if (!hasFiles(e)) return; e.preventDefault(); host.classList.remove("dragging"); host.querySelectorAll(".over").forEach((d) => d.classList.remove("over")); takeFiles(e.dataTransfer.files); });
    host.addEventListener("keydown", (e) => { if (e.target.matches("[data-drop]") && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.target.querySelector("input").click(); } });
    host.addEventListener("click", (e) => {
      if (e.target.closest("[data-move]")) { const n = e.target.closest("form").elements.num.value; return cb.move(info.t.id, n); }
      if (e.target.closest("[data-remove]")) return cb.remove(info.t.id);
      const dz = e.target.closest("[data-drop]"); if (dz && !e.target.closest("input")) return dz.querySelector("input").click();
      if (e.target.closest("[data-close]")) return cb.close();
      if (e.target.closest("[data-expand]")) { const w = host.classList.toggle("wide"); cb.setWide(w); return; }
      const g = e.target.closest("[data-go]"); if (g) return cb.go(g.dataset.go);
      const li = itemOf(e.target);
      if (e.target.closest("[data-who]") && li) {
        const k = findList(li), id = li.dataset.id;
        const cur = (PMState.get(info.t.id).add || {})[k].find((x) => x.id === id).who;
        const next = WHO[(WHO.indexOf(cur) + 1) % WHO.length];
        PMState.mutate((s) => { const it = ((T(s).add || {})[k] || []).find((x) => x.id === id); if (it) it.who = next; });
        return refresh();
      }
      if (e.target.closest("[data-del]") && li) {
        const id = li.dataset.id, ul = li.closest("ul");
        if (ul.classList.contains("cl")) {
          const k = ul.dataset.list;
          PMState.mutate((s) => { const o = T(s); if (li.dataset.custom === "1") o.add[k] = (o.add[k] || []).filter((x) => x.id !== id); else { o.hide = o.hide || []; if (!o.hide.includes(id)) o.hide.push(id); } });
        } else if (ul.matches("[data-files]")) PMState.mutate((s) => { const o = T(s); o.files = (o.files || []).filter((x) => x.id !== id); });
        else if (ul.classList.contains("notes")) PMState.mutate((s) => { const o = T(s); o.notes = (o.notes || []).filter((x) => x.id !== id); });
        else PMState.mutate((s) => { const o = T(s); o.log = (o.log || []).filter((x) => x.id !== id); });
        li.classList.add("gone"); setTimeout(refresh, reduce.matches ? 0 : 220);
      }
    });
    host.addEventListener("change", (e) => {
      if (e.target.matches("[data-drop] input")) { takeFiles(e.target.files); e.target.value = ""; return; }
      const c = e.target.closest(".tick input"); if (!c) return;
      const li = itemOf(c), id = li.dataset.id, v = c.checked;
      li.classList.toggle("ok", v);
      if (li.dataset.custom === "1") { const k = findList(li); PMState.mutate((s) => { const it = ((T(s).add || {})[k] || []).find((x) => x.id === id); if (it) it.done = v; }); }
      else PMState.setChk(id, v);
      recount(); cb.changed();
    });
    host.addEventListener("focusin", (e) => { if (e.target.matches(".tx")) e.target.dataset.orig = e.target.textContent; if (e.target.matches("[data-summary]")) e.target.dataset.orig = e.target.textContent; });
    host.addEventListener("focusout", (e) => {
      if (e.target.matches("[data-summary]")) {
        const v = e.target.textContent.trim(), base = info.t.note || "";
        if (v !== (e.target.dataset.orig || "").trim()) PMState.mutate((s) => { T(s).note = v === base ? undefined : v; if (T(s).note === undefined) delete T(s).note; });
      } else if (e.target.matches(".tx")) editText(e.target);
    });
    host.addEventListener("keydown", (e) => {
      if (e.target.matches(".tx,[data-summary]")) {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.target.blur(); }
        else if (e.key === "Escape") { e.stopPropagation(); e.target.textContent = e.target.dataset.orig || ""; e.target.blur(); }
      } else if (e.key === "Enter" && e.ctrlKey && e.target.matches("textarea")) { e.preventDefault(); e.target.form.requestSubmit(); }
    });
    host.addEventListener("paste", (e) => {
      if (!e.target.matches(".tx,[data-summary]")) return;
      e.preventDefault(); document.execCommand("insertText", false, (e.clipboardData.getData("text/plain") || "").replace(/\s+/g, " "));
    });
    host.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = e.target, now = Date.now();
      if (f.matches("[data-edit]")) {
        const v = (n) => f.elements[n].value;
        return cb.update(info.t.id, { name: v("name"), status: v("status"), start: v("start"), end: v("end") });
      }
      if (f.matches("[data-add]")) {
        const k = f.dataset.add, inp = f.querySelector("input"), text = inp.value.trim(); if (!text) return;
        const who = f.querySelector("select").value; lastWho = who;
        const item = { id: PMState.uid(), text, who, done: false };
        PMState.mutate((s) => { const o = T(s); o.add = o.add || {}; (o.add[k] = o.add[k] || []).push(item); });
        render(false); const again = host.querySelector(`form[data-add="${k}"] input`); if (again) again.focus();
        cb.changed();
      } else if (f.matches("[data-note]")) {
        const ta = f.querySelector("textarea"), text = ta.value.trim(); if (!text) return;
        const n = { id: PMState.uid(), ts: now, text };
        PMState.mutate((s) => { const o = T(s); (o.notes = o.notes || []).push(n); });
        render(false); host.querySelector(".noteform textarea").focus();
      } else if (f.matches("[data-log]")) {
        const ta = f.querySelector("textarea"), text = ta.value.trim(); if (!text) return;
        const entry = { id: PMState.uid(), ts: now, kind: f.querySelector("input[name=kind]:checked").value, text, by: "Mike" };
        PMState.mutate((s) => { const o = T(s); (o.log = o.log || []).push(entry); });
        render(false); host.querySelector(".logform textarea").focus();
      }
    });
    PMState.on("external", (why) => { if (why === "saved") return; const a = document.activeElement; if (!host.hidden && !(a && host.contains(a) && a.matches(".tx,textarea,input,[data-summary]"))) refresh(); });
  }

  window.PMReport = { init, open, refresh };
})();

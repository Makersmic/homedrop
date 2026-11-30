#!/usr/bin/env python3
"""Change the Project Map without the browser (for scripts and assistants). Writes notes.json atomically.

    python3 pmnote.py list [project-id]                       items and their ids (and the project/group names)
    python3 pmnote.py log  <item-id> worked|failed|pitfall|lesson "text"
    python3 pmnote.py note <item-id> "text"
    python3 pmnote.py add  <project-id> "<group>" "<name>" [--status planned] [--start YYYY-MM-DD] [--end YYYY-MM-DD]
                           [--before <item-id>] [--note "text"]

`add` makes a new item in the project and group you name (a new group name creates the group). It goes at the end of
that group, or just before --before <item-id> (it then joins that item's project and group). It prints the new id.
Items and ids come from data.js and from items already added on the page (kept in notes.json under "plan").
If the page is open it picks the change up when you switch back to it.
"""
import argparse, datetime, json, os, re, sys, tempfile, time, uuid

ROOT = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(ROOT, "notes.json")
KINDS = {"worked", "failed", "pitfall", "lesson"}
STATUSES = {"done", "built", "active", "blocked", "planned", "parked", "idea"}
ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def load_state():
    try:
        with open(FILE, encoding="utf-8") as f:
            state = json.load(f)
    except FileNotFoundError:
        state = {}
    state.setdefault("v", 1)
    state.setdefault("chk", {})
    state.setdefault("tasks", {})
    return state


def save_state(state):
    fd, tmp = tempfile.mkstemp(dir=ROOT, prefix=".notes-", suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=1, ensure_ascii=False, sort_keys=True)
    os.replace(tmp, FILE)


def data_items():
    """(id, project, group, name) for every T(...) line in data.js"""
    txt = open(os.path.join(ROOT, "data.js"), encoding="utf-8").read()
    pat = r'\bT\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"'
    return [(a, b, c.replace('\\"', '"'), d.replace('\\"', '"')) for a, b, c, d in re.findall(pat, txt)]


def project_ids():
    txt = open(os.path.join(ROOT, "data.js"), encoding="utf-8").read()
    return re.findall(r'\{\s*id:\s*"([^"]+)"\s*,\s*name:', txt)


def all_items(state):
    items = data_items()
    plan = state.get("plan") or {}
    items += [(t["id"], t["proj"], t["grp"], t["name"]) for t in plan.get("added", [])]
    return items


def today():
    return datetime.date.today().isoformat()


def cmd_add(a, state):
    projects = project_ids()
    if a.project not in projects:
        sys.exit(f"unknown project {a.project!r}. Projects: {', '.join(projects)}")
    if a.status not in STATUSES:
        sys.exit(f"status must be one of: {', '.join(sorted(STATUSES))}")
    start = a.start or today()
    end = a.end or (datetime.date.fromisoformat(start) + datetime.timedelta(days=6)).isoformat()
    for d in (start, end):
        if not ISO.match(d):
            sys.exit("dates must look like 2026-12-31")
    if end < start:
        end = start
    proj, grp, before = a.project, a.group.strip()[:60], None
    if not grp or not a.name.strip():
        sys.exit("group and name cannot be empty")
    if a.before:
        match = [i for i in all_items(state) if i[0] == a.before]
        if not match:
            sys.exit(f"unknown item id {a.before!r} (see: pmnote.py list)")
        before, proj, grp = match[0][0], match[0][1], match[0][2]
    item = {"id": "u-" + uuid.uuid4().hex[:10], "proj": proj, "grp": grp, "name": a.name.strip()[:120], "start": start, "end": end, "status": a.status, "before": before}
    if a.note:
        item["note"] = a.note.strip()[:500]
    plan = state.setdefault("plan", {})
    plan.setdefault("added", []).append(item)
    for k, v in (("moved", []), ("edits", {}), ("removed", [])):
        plan.setdefault(k, v)
    save_state(state)
    print(item["id"])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("list"); p.add_argument("project", nargs="?")
    p = sub.add_parser("log"); p.add_argument("id"); p.add_argument("kind", choices=sorted(KINDS)); p.add_argument("text")
    p = sub.add_parser("note"); p.add_argument("id"); p.add_argument("text")
    p = sub.add_parser("add"); p.add_argument("project"); p.add_argument("group"); p.add_argument("name")
    p.add_argument("--status", default="planned"); p.add_argument("--start"); p.add_argument("--end"); p.add_argument("--before"); p.add_argument("--note")
    a = ap.parse_args()
    state = load_state()
    if a.cmd == "list":
        for i, proj, grp, name in all_items(state):
            if not a.project or proj == a.project:
                print(f"{i}\t{proj}\t{grp}\t{name}")
        return
    if a.cmd == "add":
        return cmd_add(a, state)
    ids = {i[0] for i in all_items(state)}
    if a.id not in ids:
        sys.exit(f"unknown item id {a.id!r} (see: pmnote.py list)")
    t = state["tasks"].setdefault(a.id, {})
    e = {"id": uuid.uuid4().hex[:8], "ts": int(time.time() * 1000), "text": a.text}
    if a.cmd == "log":
        e.update(kind=a.kind, by="Claude")
        t.setdefault("log", []).append(e)
    else:
        t.setdefault("notes", []).append(e)
    save_state(state)
    print("added", a.cmd, "to", a.id)


if __name__ == "__main__":
    main()

# Project Map

An interactive Gantt chart of every project and sub-project, built from the notes, git history and
Claude Code session logs on this PC. Written for HomeDrop: plain HTML/CSS/JS, **no build step, no
libraries, no internet**, about 70 KB, same paper-and-ink look as the HomeDrop app.

## Run it (saves your edits)
`python3 ~/Work/homedrop/gantt/serve.py` then open `http://localhost:8077/` (add `--host 0.0.0.0` to use it from your phone).
Edits (ticks, edited or added list items, notes, session log) are saved to `notes.json` next to `data.js`. Without the
server the page still opens from `file://`, but edits stay in that browser only (the badge top right says which).
Agents add log entries with `python3 pmnote.py log <task-id> worked|failed|pitfall|lesson "text"`.
Deep link: `index.html#<task-id>` opens that item's report.

## Open it
- Double-click `index.html` (works from `file://`), or
- `python3 -m http.server -d ~/Work/homedrop/gantt 8077` and visit `http://localhost:8077/`.

## What you can do
- **Timeline**: one row per sub-project, grouped by project. Click a bar or name for the detail panel.
- **Where it dropped off**: a dotted red line runs from the last activity to today, with a red X and
  "Nd quiet" (10 days idle counts). Teal dotted = built but still waiting for proof on the real machine.
  A diamond with a line = raised once, nothing since.
- **What it needs**: the detail panel lists what must happen to move it and who owns each item
  (the names you list in `owners` in `data.js`). Selecting a task draws its own dependency arrows.
- **Add item** (top left) adds a task: name, status, dates, and where it goes. Every row is numbered down the left; type a position and the item goes just before that row, in that row's project and group, or leave it empty to add it at the end of a group. Open any item and use **Edit this item** to rename it, change status or dates, **Move to position #**, or (for items you added) remove it. Your changes live in `notes.json` and sit on top of `data.js`.
- **Tiles** at the top filter by status. Click the group names to fold and unfold them.
- The search box, project chips, zoom, "Quiet after", Dependencies, Collapse all and the Unblock list were
  removed on Nov 29 to give the chart the whole screen (the copy before that is not kept; ask if you want any back).

## The report (right-hand panel)
Click a bar. Poster header, progress rings (built, proven, checklists), a timeline, what it comes after / unblocks, then
three checklists (**Next steps**, **Waiting on**, **Proof checks**), **Notes & thoughts** and the **Session log**
(worked / didn't work / pitfall / lesson, the raw material for the yearly report). Click any list text to edit it, Enter
saves, Esc cancels; × removes; the owner chip on your own items cycles Mike / Claude / IT. The expand button makes it full width.

**Files:** drag files onto the Files box (or click it). With `serve.py` running they are saved in the project's own folder at
`attachments/<task-id>/` (Rhino -> `~/Work/rhino`, ToolingTracker -> `~/Work/ToolingTracker`, HomeDrop -> `~/Work/homedrop`; Other builds,
Home & Property and Ideas get `~/Work/other-builds`, `home-property`, `ideas`). Each item lists its own files, and an "All <project> files"
list shows every file in that project. The × only removes a file from the list; the file stays on disk. 300 MB limit per file; a same name gets `(2)`.

## Changing the map from a script
`python3 pmnote.py list` shows ids; `add <project> "<group>" "<name>" [--status ..] [--start ..] [--end ..] [--before <id>] [--note ..]` adds an item; `log` and `note` add session-log entries and notes. Run it with `-h` for the details.

## Your own data
`data.js` is yours and is not in git; the installer starts you from `data.example.js`. `notes.json` holds everything you do on the page. See `docs/USER-MANUAL.md` section 8.

## Files
| File | Role |
|---|---|
| `index.html`, `style.css`, `app.js` | the page |
| `report.js`, `state.js` | the report panel and the saving of your edits |
| `serve.py`, `pmnote.py`, `notes.json` | optional server, agent note helper, and your saved edits |
| `data.js` | **all the content**: projects, tasks, dates, statuses, what each needs, who owns it |

## Status words
`done` finished and proven · `built` released but not proven on the real machine · `active` in progress ·
`blocked` waiting on something outside the code · `planned` not started (bar = sequence only, not a
commitment) · `parked` set aside by Mike · `idea` raised once, never followed up.

## Sources (snapshot of 2026-11-29)
- `~/Work/rhino/notes/` (handoff-current, roadmap, parking-lot, checks-passed, agent brief, video script)
  and the two Rhino repos' git tags and commit dates (release dates on the bars)
- `~/Work/ToolingTracker/notes/` (handoff, roadmap) and `CHANGES.md`
- `~/Work/homedrop/` (README, OPERATIONS, git log)
- Claude Code sessions in `~/.claude/projects/` for Work, Work-rhino and Work-ToolingTracker (32 sessions,
  Oct 31 to Nov 29). Only the user's messages and final replies were read.

- `~/Downloads/PROJECT_HISTORY_EXTRACT.md`: a claude.ai chat's saved-memory index (added Nov 29). Items
  from it say "chat history extract" in their sources. Its dates are when memory was last saved, so they are
  approximate, and where it disagreed with the files on disk (e.g. macro builder) the files won.

## Limits to know about
- **Not covered: claude.ai web chats.** They are not stored on this machine. The earlier Rhino Studio
  threads (before Nov 1) and the PirateBox build are only known second-hand. Add them to `data.js`
  if you want them on the chart.
- Dates come from git tags, handoff notes and session timestamps. A few are approximate (marked in the panel).
- "Built" and "proven" percentages are judgement calls from the notes, not measurements.
  Proven means checked on the real machine; the machine-check count comes from `checks-passed.txt`.
- The page is a snapshot. It does not read the project folders live.

## Refresh it
Ask Claude: "update the project map". It re-reads the handoffs and git logs and edits `data.js`
(change `asOf` too). To edit by hand, copy a `T("id", "project", "group", "name", start, end, "status", {...})` line.

## Putting it inside HomeDrop
Copy this folder to `www/gantt/` and run `setup/deploy.sh <router-ip>`. It is then at
`http://homedrop/gantt/` (relative paths only, no CDN). To add a HomeDrop tab, add `["gantt","Projects"]`
to `TABS` in `www/app.js` and an `<iframe src="gantt/">` section. Not done yet because HomeDrop has never
run on the real router and `deploy.sh` runs its tests first.

## Style guide

`style-guide.html` (open it at `/gantt/style-guide.html`) documents the look of the chart and especially the reports: colour meaning, status vocabulary, type, report anatomy, motion, content rules and accessibility. Read it before changing `style.css` or `report.js`, and update it in the same change.

# Changelog

Newest first. The text under a version heading becomes the release notes that Settings > Info shows ("What is new").

## Unreleased
- Hull Designer: the controls are now organised as four stages (Shape, Build, Float, Output); each shows only what it needs, and the file downloads moved to Output > Export.
- Hull Designer: **Build** stage with real skin and bulkhead thickness (shown in 3D, used for bulkhead outlines and skin weight), seam methods (stitch and glue, finger joints, butt joint with backing strip, bulkhead tabs through slots), stitch hole patterns (single, staggered, double, pairs), spacing, setback, path and end margins, for full size or scale models. Holes, slots and fingers go into the flat parts, the sheets and the laser/CNC files (DXF layers CUT, HOLES, SLOTS, MARKS), and a cut list (CSV) is available.

- Hull Designer, skeleton construction: a list of bulkheads you can add to, remove, edit and space evenly; each bulkhead can be a solid plate, a closed ring (O) or an open ring (U); runner strips (keel, chine, sheer, panel) with matching notches cut into every bulkhead and listed as stock parts; and a **Construction** 3D view that shows the cut bulkheads and runners assembled, with the skin off, see-through or solid. Rings, notches and tabs go through to the sheets and the laser/CNC files.

## [1.1.0] - 2026-12-06
- New **Games** tab: a shelf of the family's games with their covers.
- New **System** page in Settings: restart HomeDrop's services and check the drive's health.
- New **Apps** tab: a shelf of small tools inside HomeDrop (can be hidden in Settings > View).
- First app: **Hull Designer**, a web version of Gregg Carlson's *Hulls* for hard-chine plywood boats. Four linked views (section, profile, plan, 3D), data table, water and stability, flat patterns and sheet layout, DXF export. Opens and saves the original `.hul` files, and saves designs to HomeDrop.
- Hull Designer: the drawing fills the screen with the controls hovering over its right edge; adjustable 3D lighting; **Export STEP** (closed solid, millimetres); a History page about the original author. **Weights on board**: drag an outboard, inboard engine, fuel tank, battery, person, cooler or other weight onto the plan, profile, section or 3D view (or add it and pick a place from a list), and the boat settles with the heel, trim, draft and freeboard those weights give, or tells you it capsizes (a see-through ghost of the part follows the pointer while you place it, and the boat holds still until you let go). **Scale model mode** for RC boats: millimetres and grams (any mix of in/cm/mm and lb/oz/kg/g), real-size radio-control parts (LiPo and NiMH packs, ESCs, brushed and brushless motors, servos, receiver, ballast), a 1:N ratio with the full-size equivalent and hull speed, a hull-weight estimate by skin material, scale-correct weight and ballast, and one-step Shrink/Enlarge. 3D view: the transom is now a solid face, and the water is a sheet with a hole where the hull sits (it never cuts through the boat) with a blue line where it meets the hull.

## [1.0.2] - 2026-11-29
- Fix: **Update now** asks GitHub again before installing, instead of trusting an earlier check, and says so when you already have the newest version. (Found while testing an update on a fresh clone.)

## [1.0.1] - 2026-11-29
Maintenance release that proves Settings > Info > Update now works on a fresh install. No other changes.

## [1.0.0] - 2026-11-29
First public release.
- Home server for a normal computer: shared files and photos, calendar (with phone calendar feeds), shopping, chores, recipes, notes, weather, wall display and photo frame.
- Settings: Theme (colour themes, day/night, fonts including your own, background picture or video, panel opacity, rounded corners; for everyone or this device only), View (choose your tabs), WiFi, Photos, Files, Info.
- Gallery with your own galleries; Notes that can be posted on Today; Babysitter page with a tick-off checklist and a private sitter link.
- Project Map (Gantt chart and reports) inside HomeDrop.
- Family circle: pair homes over Tailscale and share messages, recipes and photo galleries.
- Updates from GitHub releases or a dropped file, with a PIN, a saved copy of the old version and undo.

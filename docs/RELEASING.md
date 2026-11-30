# Releasing HomeDrop

How a new version reaches people's Settings > Info page.

## One-time setup (already described in the walkthrough)
1. The repository must be **public**. HomeDrop reads `https://api.github.com/repos/Makersmic/homedrop/releases/latest` without a login; a private repository answers "not found".
2. `server/updater.py` has `REPO = "Makersmic/homedrop"`. Change it if the repository is ever renamed or moved.

## Every release
1. Decide the number (`1.2.3`: fix, feature, big change) and put it in `VERSION`.
2. Add a section to `CHANGELOG.md`: `## [1.2.3] - YYYY-MM-DD` followed by plain bullet points. This text is shown to users as "What is new".
3. Run `bash tests/run.sh`. It must end with `ALL GOOD`.
4. Commit: `git add -A && git commit -m "Release 1.2.3"` (check `git status` first: `gantt/data.js`, `gantt/notes.json`, `firmware/`, `mock/data/` are ignored on purpose and must never be committed).
5. Tag and push: `git tag v1.2.3 && git push && git push origin v1.2.3`.
6. GitHub Actions (`.github/workflows/release.yml`) checks the tag matches `VERSION`, builds `homedrop-1.2.3.tar.gz` and publishes the release. Watch it under the repository's **Actions** tab.
7. On any HomeDrop that is not a development copy: Settings > Info > **Check now**. It should show 1.2.3 and **Update now**.

No Actions? Build by hand: `bash setup/make-update.sh` then
`gh release create v1.2.3 dist/homedrop-1.2.3.tar.gz --title "HomeDrop 1.2.3" --notes-file notes.md`.

## Rules that keep updates safe
- A version only ever goes up. The number must be `x.y.z`; the tag must be `vx.y.z`.
- Never put secrets, Wi-Fi passwords or personal data in the repository or a release file.
- Keep your own working copy marked as a development copy (`.dev-copy`, already ignored by git) so it never overwrites itself.
- If a release turns out bad, publish a newer fixed one. People can also use Settings > Info > **Go back** on their own machine.

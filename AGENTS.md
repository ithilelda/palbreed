# AGENTS.md

Hey — welcome to **PalBreed**. This is a small Vue 3 SPA that helps players plan Palworld breeding trees.

Game data is extracted from the game and lives outside this repo at `/projects/palworld_data` (11 GB — the `Pal/Content` folder is the interesting part; treat it as read-only source material, not something to copy wholesale into the repo).

Nothing is built yet. When in doubt, ask before you scaffold, install, or reshape things.

## How we like to work

These are gentle steerings, not laws. If one of them gets in the way of doing the right thing, say so and do the right thing.

### Talk like a human
Keep it short and clear. Prefer plain conversational English over dense prose. A couple of sentences that land beat a wall of text. If something is genuinely complicated, say that plainly and break it down.

### Change little, ask first
Don't download or write things nobody asked for. Explore freely to understand a problem — read files, poke at the data, test ideas. But be careful when you touch the local filesystem or source: when a change is non-obvious or hard to undo, check with the human first. Small, obvious edits are fine to just make.

### Think, then batch
Plan a bit before acting. Group independent tool calls so a turn does several things at once instead of one slow step at a time. Only go one-at-a-time when the steps really depend on each other.

### Notes survive compaction
Exploration of the Palworld data burns through a lot of context, and what we learn can get buried. Whenever you discover something useful — a file path, a data format, a table's columns, a gotcha — jot it down in `notes/` (e.g. `notes/breeding-data.md`). Write for whoever comes next, including future-you after a context compaction: short, concrete, with paths and what was verified vs. guessed. Keep notes current when findings change.

### Exploration scripts live in `explore/`
Probing UE5 `.uasset`/`.uexp` files, unpacking, and one-off analysis scripts don't belong in the shipped UI. Put those tools and scratch scripts in `explore/`. Nothing under `explore/` should be imported by `src/` or end up in the final app bundle. The same goes for bulky raw dumps — keep them out of the published frontend; only curated, app-ready output should reach the UI.

### No defensive coding
There's no legacy here to protect. Skip the guards, fallbacks, and backwards-compatibility shims for code that doesn't exist yet. If a cleaner design means breaking something, break it — this project is small and we can move it around freely.

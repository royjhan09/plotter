# Plotter: development rules

## Running Plotter

- **The desktop app the user uses is the build**: their shortcut runs `npm start` (`scripts/start.mjs`), which
  builds only when the code changed (about 3 s) and starts Electron on `out/`. Code changes reach it when it is next
  started, never by restarting it under them.
- **Test in `npm run dev:browser`**: it runs beside the desktop app (its own browser profile, the same Plotter data),
  serves the test view at localhost:5173 and the dev bridge with the `debug:*` readouts.

## Context budget (every model call)

Everything sent with a model call is paid for on every call, and again on every tool round of one reply (Plotter
keeps no conversation on the server). So:

- **Always sent: only what is small, needed often, or never changes.** Stable, shared text goes first: it is
  cached across messages and chats.
- **Loaded when needed: anything large, only sometimes needed, or that grows with the user's data** (the design kit,
  connected apps, Market tools, long lists). The model gets one line saying it exists and opens it with
  `open_capability` the first time a reply needs it; its guide and tools then arrive for the rest of that reply
  (`Capability` in `main/assistant.ts`; a tool may return `addTools`).
- **What changes goes last:** memories, project notes, the chat beside, this turn's ask. Anything that changes
  between calls must not sit before text that could otherwise be cached: Plotter sends such parts after the history,
  as a note for the reply (`CHANGING_PARTS` in `main/assistant.ts`), never inside the instructions.
- **Lists that grow get a cap** (memories: newest up to `MEMORY_CAP`; project memory: `PROJECT_MEMORY_LIMIT`).
- **Send once, then only changes,** where a session keeps context (Claude Code: the kit, project and pictures notes
  go once per session and again only when they change).
- **No model calls that are not needed now** (e.g. no title or suggestion calls between a team's turns).
- **Measure before and after** any change to what a call carries, on the dev server (`npm run dev:browser`):
  `debug:setup` (chat id) gives the size of every part of a reply's set-up; `debug:usage` gives input, cached and
  output tokens per call, tagged by what the call is for (`debug:usageClear` resets it).

The same rule applies to features Plotter builds into the apps it helps make.

## Design kit: keep Plotter's look in it

Plotter's own look is also the user's design kit (`private/main/plotterKit.ts`, brought into kits by
`private/main/kits.ts`). So when you build a new interface piece or settle a layout or format for Plotter:

- **Add the piece to the kit** as a component (self-contained HTML with its `<style>`, adjustable values as CSS
  variables with the kit's tokens as defaults, a clear use-when, its level and what it is built from).
- **Add the agreed format as a guideline** (spacing, grouping, how a page is laid out): a line of the kit's guideline
  skills (design-ui, design-ux, design-copy); colour, logo and type choices are lines of the brand skill (the Plotter
  brand). A method (steps for a job, not a line to follow) is a skill of its own that loads when needed
  (`CATALOG_SKILLS` in `private/main/skillCatalog.ts`), not a kit line.
- **Deliver it to existing kits** with a new step in `REFRESHES` (`plotter-N`) that adds what is missing and never
  overwrites what the user edited, and check it on the Design kits page.
- **Do it every time, unasked, in the same piece of work**: the user should never have to remind you. This covers
  behaviour, motion and interaction as much as looks (how something moves, is dragged, opens, reacts, is tuned to feel
  right), and changes as much as new pieces: when a piece in the app changes, its component or guideline in the kit changes
  with it (a refresh step that updates it unless the user edited it). Before each commit that touches the interface,
  list what it adds or changes there and check each has its component or guideline.
- **Build to the kit's guidelines, too**: Plotter's own screens follow them as much as the apps it helps make. They
  are skills that load with files: while the dev app runs, it keeps `.claude/rules/plotter-*.md` current from the kits
  (design-ui, design-ux, design-copy and brand load when you touch screen files, performance for any code; git ignores
  them). Never edit those files: change a line in the kit (its seed in `plotterKit.ts`/`plotterPerf.ts` and a refresh step). Before
  each commit, check what it adds against them: above all, no help text on screen unless it is crucial.
- **Text sizes come from the type scale** in `renderer/src/plotter.css` (`:root`): a role (`--role-page-title`,
  `--role-item-title`, `--role-section`, `--role-name`, `--role-desc`, `--role-body`, `--role-label`, with their
  weights) where one fits, else a step (`--type-2xs` … `--type-display`). Never a px font size for text (icons and
  glyphs drawn with a font size are fine), so one change restyles similar text on every page.

## Performance kit: build fast from the start

Plotter's own speed practices are also the user's performance kit (`private/main/plotterPerf.ts`, delivered by the
steps in `REFRESHES` (`perf-N`) in `private/main/perfKit.ts`; shown on Design kits › Performance, and read by Claude
Code and ChatGPT whenever they write app code). So:

- **Meet its budgets in every piece of work**: the first screen loads only what it shows (pages and heavy libraries
  load on first use), a click answers within 100 ms, motion stays at 60 frames, loops sleep once settled (nothing runs
  at rest), looping effects animate transform and opacity only, the window's code ships minified.
- **Measure before and after** a change meant to make something faster: the first screen's script (build into a
  scratch folder with `npx electron-vite build --outDir <scratch>` and add up what the entry and App chunks import),
  frames at rest (count `requestAnimationFrame` calls over 3 s in the pane, and the running CSS animations and CPU too: CSS loops ask for no frames; in the desktop window `debug:atRest` gives both and `debug:pages` every page Plotter holds), long frames (a `long-animation-frame`
  observer while you use it; in the desktop window `debug:frames` (seconds) records them while you use it). Put the numbers in the commit.
- **Keep every lesson in the kit, unasked**: when you find and fix something slow, add the guideline (a line of the
  performance skill), budget or pattern to
  `plotterPerf.ts` in a new `perf-N` list with its own step (each step adds only its own items, never what the user
  removed or edited).

## Parts: harvest as you build

Plotter is a desktop app, so it is also the source of the user's desktop parts: the parts library
(`private/main/parts.ts`) delivers Plotter's own files, listed in `private/main/plotterParts.ts`, and the desktop
starter (`private/starters/desktop/`) as the first set. A new project starts from its type's starter, and Claude Code
copies parts in with `starter_copy` and `part_copy`. So:

- **A generic piece built for Plotter becomes a part in the same piece of work, unasked**: a module another app would
  use as it is (a store, a hook, a script, a check), with its test. Add it to `PLOTTER_PARTS` (its files as Plotter's
  paths). It reaches the library on the next start and follows Plotter's changes while the user has not edited it.
- **Keep shared files shareable**: what a part lists stays free of Plotter-only imports. Where the starter needs one
  of them, list it in the starter's `files` too (`SHARED`), never as a copy.
- **The starter stays runnable**: after changing it or a shared file, copy it into a scratch folder, then run
  `npm install`, `npm test`, `npm run typecheck`, `npm run budget` and `npm run deadcode`.

## Retire, don't keep

When something replaces an old piece (an icon, a layout, a flow, a prompt, a format, a setting), the old one is deleted in
the same piece of work: its code, its styles, its fallbacks, its helpers and the constants only it used. Never keep it
"just in case" or as a fallback: a fallback that can still draw the old look (even for a moment while something loads)
is a bug, and kept code makes every later change harder. Old saved data is converted, or read in one place, never kept
alive by keeping old screens.

- **Make the new one complete from the first frame**: if it depends on something that loads (roles, settings), give it
  what it needs up front (e.g. `MAPPER_IDENTITY` in `shared/api.ts`) rather than drawing the old piece meanwhile.
- **Delete what can no longer happen**: when a limit changes (the idle world stops at stage 3), the parts past it go
  too (its sizes, clouds and styles), not just the number.
- **Before each commit, sweep**: `npm run deadcode` lists unused locals and imports, exports nothing uses, and
  classes in `plotter.css` no code uses (`-- --fix` removes those rules and the animations only they used), and fails
  while it finds anything. Delete what it finds, or say why it stays. `npm run budget` builds into a scratch folder
  and fails when the first screen's script passes `checks.startBudgetKb` in package.json (`-- --why` shows what
  fills each piece); put its number in the commit when it changed.


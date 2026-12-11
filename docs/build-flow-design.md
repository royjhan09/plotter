# Building from a reference: the new flow (draft)

## Why change

The creature-game test (11 December) built a reference-inspired game in six vertical steps, each built, played by the
Overseer and reworked before the next. It took about 2 h 10 min of active time (84 min of building), about $25 of
Claude Code and 106 ChatGPT calls, and the result was not worth either. Steps 5 and 6 spent 56 of the 84 minutes on
art and motion before the game had a core worth judging, and every step waited on the one before.

The new flow studies first, lets you pick, builds the logic fast with no reviews, works out what "feels right" in
parallel, and only then spends review effort, against a standard written down beforehand.

## The flow at a glance

```
 1. Quick study ──► 2. You pick ──► 3a. Logic MVP (Claude Code alone, features in parallel)  ──┐
    (shallow,          (features,       universal parts first, free stand-in assets            │
     breakdown)         parts, depth)                                                          ├─► 5. Feel work ─► 6. Checks ─► done
                                    ──► 3b. Deep study (Plotter, in parallel)                  │    per feature     per feature,
                                            only what you picked, at the depth you set         │                    then once for
                                    ──► 4. Judge the benchmark: well / better / missing ───────┘                    the whole game
```

Stops (step 7) apply everywhere: a few tries, then it asks you.

## 1. Quick study: break it down, shallow

A short look, not a full study: the store page, one trailer and one playthrough video (or a few minutes of play when
the game is on this PC). Its output is a **breakdown**, saved as data rather than prose:

- **Features**: the systems a player meets (encounter, battle, capture, collection, overworld…), one line each.
- **Parts** of each feature:
  - rules (damage, turn order, the creature AI);
  - content (stats, moves);
  - presentation (animation, effects, screen effects);
  - audio (sounds, music);
  - UI (menus, HUD).
- **The overlap table**: features down the side, parts across. A part used by several features is a **universal
  part**: the game state and data model, scene flow and input, and the **feel kit** (hit-stop, screen shake, flash,
  easing, the sound bus). The table says which features each universal part serves.
- **First impressions** per feature: what looks done well, what looks weak or missing, and a suggested depth for the
  deep study (below).

It is cheap on purpose: no frame-by-frame timing and no psychology essay yet.

## 2. You pick

The breakdown opens as a table with a tick on each feature and part, and a depth per feature.

- **Scope**: you usually decided what you liked when you chose to study it; this is one more confirmation, now that
  the parts are visible. Untick what you don't want (keep the battle, drop the overworld). Universal parts follow from
  what is ticked.
- **Depth**: each feature has a level for how thoroughly it is (or will be) studied:

| Level | Name | What it reads | Roughly |
|---|---|---|---|
| 1 | Glance | the quick study only | 25% |
| 2 | Look | one video of the feature: its moments with times | 50% |
| 3 | Study | plays or several videos: every moment, measured timings, why each works | 75% |
| 4 | Deep | plus rare cases, frame-by-frame timing, sound layers, a second game to compare | 100% |

  The quick study suggests a level per feature. Before the deep study you may set any level; after it you can only
  raise one (a raise studies only what the higher level adds). The table shows each feature's level and how much of
  it is done.

## 3a. The logic MVP: Claude Code alone

Built straight after you pick, while the deep study runs.

- **Universal parts first**, then one **track per feature**, as many side by side as can run (see "How many tracks
  at once"). When fewer can run than are ready, a universal part beats a feature track.
- **Each track works on its own branch** (a git worktree per feature), merged when its tests pass, so two tracks never
  edit the same files at the same time. A universal part lands before the features that need it start.
- **Judged by programs only**: the game's own tests and a scripted run through the play tool (no model reads it). No
  Overseer, no chat back-and-forth, no polish. Done means the feature's rules work end to end.
- **Free stand-in assets** from famous public sets, so it looks like a game early and progress is easy to judge (see
  Assets). Picking and placing them is part of the MVP; drawing new art is not.
- **Minimal content**: only what it takes to test each system and for you to judge it: one small map, the creatures
  and moves the tests need, a sound per kind of event, the effects the standard's moments need. Never the
  benchmark's full set of regions, stages or creatures: those take fine-tuning and money, and once the systems are
  right, adding content is assured to work.

### How many tracks at once

As many as can run; nothing is fixed. What limits it:

- **Your Claude Code plan's limits.** Tracks side by side don't cost more in all, but they spend the plan's 5-hour
  window faster. Plotter already reads each window from Claude Code's runs (the plan meter), so it starts another
  track only while the window's forecast says the running ones can finish in it.
- **What is ready.** A feature that needs another (capture needs the battle) waits for it, and every feature waits for
  the universal parts it uses.
- **Shared files.** Tracks in their own worktrees never collide while working, but merging two that touched the same
  file needs a fix-up; universal parts landing first keeps this rare.
- **This PC.** Each track runs the engine for its tests and scripted plays: about one track per two CPU cores, read
  from the machine, so the PC stays usable.

**Seen at a glance:** each running track shows as its own Claude Code mascot in Plotter, labelled with its feature
(the battle, capture…), so the number of mascots at work is the number of tracks running. A track waiting for its
turn or for another feature shows its mascot resting; a finished one leaves.

**As built (step 2):** Start a project from it, on a study with a breakdown, says the folder, how many features and
how many at once, then builds into the project already started from the study (its folder as it is, in git with
nothing uncommitted) or else makes a new project and folder in git, and opens the build's chat. A Set-up track runs
first in the folder itself (project, test runner, checks, the data model every feature stands on); then each part
two or more ticked features share; then a track per feature, waiting for its shared parts and the features it
`needs` (the quick study names them). Each runs in a worktree on `track/<id>`, its node_modules linked from the
project. When a run ends Plotter checks it committed, merges the base into its branch (a conflict goes back to
Claude Code to resolve), runs the project's checks (`npm test`, typecheck, deadcode, or `.plotter/checks.json`),
then fast-forwards the base, one merge at a time, removes the worktree and starts what is ready. Not yet: the
scripted play run as a check (the checks are the project's own for now), and free stand-in assets (step 5).

## 3b. The deep study: Plotter, in parallel

ChatGPT studies only the ticked features, each at its level, from the reference's play videos (and its play, where it
runs on this PC). It is about what makes it good to play, not how it is coded:

- speed and timing, animation, effects and screen effects, how things change from one state to the next;
- what each does to the player (anticipation, relief, pride) and **when** it happens.

It writes each feature's **reference standard**: a list of **moments**. Each moment has its trigger, what changes, its
timing as numbers where it can be measured (hit-stop ~80 ms; the result screen 0.4 s after the last hit), and the
feeling it is for. The existing played-study pieces do the work: Claude Code records what happens, ChatGPT says why,
and what is learned joins the effects library.

## 4. Judge the benchmark, don't copy it

The aim is not a copy. Each moment of the standard gets a verdict and a decision:

| Verdict | Decision |
|---|---|
| Done well, and we have nothing of our own | **Follow**: catch up to it |
| Done well, and our library already has a way (a kept effect) | **Compare**: the Overseer judges which is better; unsure, **you decide** |
| Could be better | **Improve**: our own way, aiming past it |
| Missing (something it should have had) | **Add**: our own idea |
| Not wanted | **Skip** |

You see the decisions with the standard and can change any. Only Follow, Compare, Improve and Add go to the feel work.

**As built (step 3):** Study what's ticked asks the study-game method's deeper study (B), which saves with
`study_standard`, one call for every feature it studied: each moment's trigger, what changes in order with times,
its targets as numbers (measured, seen or guessed), the feeling, the source, a verdict (done well, could be better,
missing, not wanted), an effect id where a kept effect already does it, and our idea for Improve or Add; plus each
feature's numbers, the build plan and what is still to try. The program sets each decision from the verdict (done
well: Follow, or Compare with an effect; could be better: Improve; missing: Add; not wanted: Skip) and marks the
feature studied to its depth. The standard shows inside the feature's row on the study page, each moment's decision a
pill with a menu; a decision the user changed is kept when the feature is studied again. STUDY.md, which a project
started from the study gets, carries every moment not skipped with its targets. The deeper study's chat is handed
the library's effects index and offered only study_scan and study_standard (a quick study keeps study_save and
study_breakdown). Not yet: Compare judged by the Overseer (step 4 of the order below), and a played study's moments
feeding the standard (Study level on a game that runs on this PC still goes through Play a window).

## 5. Feel work, per feature

Starts per feature once its MVP track and its standard are both ready; other features carry on meanwhile.

1. **Gap list**: the MVP's moments set against the standard (measured from the play tool where it can be: timings,
   what changes on screen).
2. **For each gap, Claude Code researches the way**: how others do it, and the options (a sprite sheet or a
   code-made effect, a shader or a tween, a sound per hit or a layered one), with what each costs. It picks one,
   says why in a line, and builds it. Ways already in the effects library come first.
3. **Universal pieces go in the feel kit**, so one shake or hit-stop serves every feature.

**Named methods first.** A gap whose way has a standard name is briefed with that name (forced perspective, raycast
and distance-proportional scale; level streaming, trigger volume and unload; a flow field; an orthographic camera
with path nodes), so Claude Code starts from the known method instead of trying several and choosing among them.
The names live in the kit's game lines (their "ask for:" part) and in the effects library's ways; research (step 2)
runs only for a gap no named method covers, and what it settles is kept with its name for the next build.

## 6. Checks: per feature, then the whole game once

- **Per feature**, when its gap list is done: the Overseer plays that feature's moments and scores each against the
  standard (pass, near, fail, with the measured figure beside the target). Failures go back as a list. A moment's
  sound and animation are judged together, never apart, so the timing between them is part of the moment.
- **Whole game, once**, by itself as soon as every ticked feature passes: what crosses features (pacing across the loop, music
  changes between scenes, the feel kit still fitting everywhere).
- **A change to a universal part re-checks** every feature the overlap table says it serves, and only those.

## 7. Stops: never try forever

- Each gap gets **3 tries**. If its score has not risen in 2 of them, it stops and asks you.
- A gap that needs **assets it cannot get free** (no fitting free set, AI-made art past what it does well) goes on a
  list with its options (a free set that nearly fits, AI-made within limits, what to buy) for you to decide; the work
  moves on to the next gap.
- A gap blocked on you waits; the other features don't.

**As built (step 4):** every build plans a feel track per ticked feature (after its own track) and a Whole game track
(after them all); a build planned before gets them when read. A feel track starts once its feature is merged and its
standard is in (it waits, saying so, and starts when the deeper study saves); its moments are taken from the standard
as it stands then, Skip left out (all Skip: nothing to tune). Its Claude Code gets the moments as
`.plotter/feel/<feature>.json` in its worktree, with play: it writes `now` (measured with play) and `way` for each, or
`assets` (why and options) for one it cannot get free, and commits the file with the code. When its turn passes the
project's checks, Plotter first finds whether the game can be played (no model call), then the Overseer plays the open
moments in one headless call (`checkFeel`: play and `score_moments` only) and scores each pass, near or fail with the
figure measured; what is not there goes back with its score and try. Each moment gets 3 tries (the rule of 2 without a
rise is kept, though with 3 tries it can only bite on the third); a stopped moment, one needing assets, or a Compare
the Overseer is unsure of is set aside. With nothing open the track merges; with moments set aside it then waits for
you with them in its tooltip: Try again (fresh tries for those) or Leave as is. The Whole game track runs in the
project's folder: the Overseer plays the loop across features first, and only what it finds goes to Claude Code, then
it is played again (the track's own 3 tries). Not yet: a change to a shared part re-checking the features it serves
(shared parts merge before features start, so only a later Try again can change one), the gap list measured by
Plotter itself rather than by Claude Code with play, and the asset options' choice acted on (Try again or Leave as is
only).

## Assets: famous free sets as stand-ins

Stand-ins make progress easy to see and judge, as the session using real creature sprites showed. They are free, well
known and licensed for use, so the build stays shippable:

- **Creatures**: Tuxemon (an open-source creature collector; its monsters are mostly CC BY-SA: free to use with
  credit, and changed sprites shared under the same licence; each sprite's licence is checked when copied in).
- **Tiles, UI, effects and sounds**: Kenney's packs (CC0: free for any use, no credit needed).
- **Music**: CC0 or attribution tracks (OpenGameArt, Kevin MacLeod).

Each asset's licence is recorded when it is copied in (the asset library already does this), a CREDITS.md is written
from those records (nothing writes it today), and the release check's licence rule already holds anything
non-commercial. Sprites from commercial games are not used: they are not free.

**As built (step 5):** stand-ins are found with you, not fetched by Plotter on its own (Kenney's packs come through a
signed link behind a donation prompt, so they have no fixed address). Feature tracks use what the project already has
(assets/, the asset library) or plain shapes, never draw art or fetch files, and list what each should get in
`.plotter/asset-needs/<track>.json`. The tracks row counts them ("2 stand-ins to find", plus feel moments set aside for
assets, whose menu gains Find assets together); a click opens one Stand-ins chat: Claude Code in the project's folder
with the browser beside it, sent the list and following the find-assets skill: a few places per need (Kenney,
Tuxemon, OpenGameArt, itch.io's free packs, music sets), options shown in the browser with their licences, you pick
and press Download yourself, it copies only the files used. Every file brought in is recorded with `asset_record`
(licence, source, author, title, the need it fills, which it crosses off); library copies go in the same records
(`.plotter/assets.json`), and CREDITS.md is written from them by licence, those asking for credit first. The release
check holds a licence that is missing or non-commercial, a missing CREDITS.md, or an asset asking for credit with no
author. Not yet: the art rules' counts (palette, outlines, sun side) on stand-ins from different sets.

**Art rules that make mixed and AI-made art agree** (kept as 2D-game lines of the kit, from Midnight Game Devs'
shorts): one cell size for every sprite; one palette fixed from a finished small screen, as per-material ramps, with
off-palette colours remapped within their ramp by brightness; outlines by role, fixed from the transparent edge; one
sun at the top left in every request, never a mirrored lit sprite. Each has a count a program checks (colours off
the palette, colours per object, half-transparent edge pixels, sun-side brightness), so stand-ins from different
sets can be brought together before anyone judges them by eye, and the eye judges last, at game size.

## What exists, and what is new

Reused as they are:
- played studies (Claude Code records, ChatGPT explains), moments and the effects library;
- the research board's why/lacks and ideas (the base of step 4's verdicts);
- the play tool, the Overseer's judge, its 3-try cap and its wait-for-you state;
- fresh Claude Code sessions per step;
- the asset library's licence records and the release licence check.

New:
- the **breakdown** as data (features, parts, overlap table, universal parts), with its pick table and depth levels;
- the **reference standard** (moments with measured targets and a decision each);
- **parallel feature tracks**: several Claude Code runs for one project, each in its own worktree, with a limit and
  universal-first order (today one step runs at a time and nothing isolates two runs);
- **feel work** driven by a gap list, with the way researched per gap;
- **Overseer checks per feature against the standard**, the whole-game pass and the re-checks a universal change sets off;
- **free stand-in asset search** and CREDITS.md.

Retired: the 3–8 vertical build steps for a game made from a reference, and the Overseer check after every step.

## How we'll know it's better

Rebuild the same creature game with the new flow and compare from the usage record: active time, Claude Code cost,
ChatGPT calls, and your judgement of the result. The target is less of the first two for a result you'd keep.

## Decided (11 December)

1. Tracks: as many as can run, limited by the plan window, readiness and the PC; no fixed number.
2. The whole-game check runs by itself when the last feature passes.
3. Four depth levels.
4. The first build uses only the minimum content and assets needed to test and judge it.

## Order of work in Plotter

1. Breakdown as data, the quick-study method and the pick table with depth levels.
2. Parallel tracks: worktrees, the limit, universal-first order, merging. (Built.)
3. Reference standard and the benchmark verdicts. (Built.)
4. Gap list, feel work and per-feature checks with the stop rules. (Built.)
5. Free stand-in assets and CREDITS.md. (Built: found with you, see Assets.)
6. The rebuild test, measured.

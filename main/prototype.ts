import { app } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { getChat } from './store'
import { writeAtomic } from './files'
import { prototypeChanged } from './appEvents'
import { adoptScreens, joinProject } from './build'
import { oneJson, type LocalTool } from './openai'
import { listAssets } from './assets'
import { searchAssets } from '../shared/assets'
import { generateWithKey } from '@private/main/images'
import { flowsOf } from './flow'
import { boardNote } from '../shared/board'
import { compactFlow, gapSize, gapText, protoGap } from '../shared/flow'
import { applyProtoOps, compactPrototype, mockPrompt, mockSize, newPrototype, protoSum, screenOf, setUpReport, type Device, type SetUpResult, type ProtoOp, type Prototype, type ProtoVersions } from '../shared/prototype'

/**
 * Prototypes on disk (one JSON file each, under userData/prototypes): made by the user or drafted by Plotter in a
 * chat, edited in the panel beside it, painted on request with the user's image key.
 */

const dir = (): string => join(app.getPath('userData'), 'prototypes')
const fileOf = (id: string): string => join(dir(), `${id.replace(/[^\w-]/g, '')}.json`)

export function getPrototype(id: string): Prototype | null {
  try {
    // a bar saved with drain: true (before a bar could be health) empties over time
    return JSON.parse(readFileSync(fileOf(id), 'utf8'), (k, v) => (k === 'drain' && v === true ? 'time' : v)) as Prototype
  } catch {
    return null
  }
}

export function savePrototype(p: Prototype): Prototype {
  if (!p?.id || !Array.isArray(p.screens) || !p.screens.length) throw new Error('That is not a prototype.')
  mkdirSync(dir(), { recursive: true })
  writeAtomic(fileOf(p.id), JSON.stringify(p))
  return p
}

export function createPrototype(input: { chatId?: string; title?: string; device?: Device }): Prototype {
  const chat = input.chatId ? getChat(input.chatId) : null
  return savePrototype(newPrototype(input.title || chat?.title || 'Prototype', { ...(input.chatId ? { chatId: input.chatId } : {}), ...(chat?.projectId ? { projectId: chat.projectId } : {}), ...(input.device ? { device: input.device } : {}) }))
}

// ── saved versions: each one a file of its own (read only when it is brought back), pictures stored once by their
// hash and shared between versions, and a small index for the menu ──

const versionsDir = (id: string): string => join(dir(), `${id.replace(/[^\w-]/g, '')}.versions`)
const versionsCache = new Map<string, ProtoVersions>()

export function prototypeVersions(id: string): ProtoVersions {
  const hit = versionsCache.get(id)
  if (hit) return hit
  let v: ProtoVersions = { list: [], head: null }
  try {
    v = JSON.parse(readFileSync(join(versionsDir(id), 'index.json'), 'utf8')) as ProtoVersions
  } catch {
    // none saved yet
  }
  versionsCache.set(id, v)
  return v
}
function writeVersions(id: string, v: ProtoVersions): ProtoVersions {
  mkdirSync(versionsDir(id), { recursive: true })
  writeAtomic(join(versionsDir(id), 'index.json'), JSON.stringify(v))
  versionsCache.set(id, v)
  return v
}

/** Saves the prototype as it is now as a new version (the next number; named, or "Version n"). */
export function saveVersion(id: string, name?: string): ProtoVersions {
  const p = getPrototype(id)
  if (!p) throw new Error('That prototype is gone.')
  const v = prototypeVersions(id)
  const n = (v.list[v.list.length - 1]?.n ?? 0) + 1
  const pics = join(versionsDir(id), 'pictures')
  mkdirSync(pics, { recursive: true })
  const stored = JSON.stringify(p, (k, val) => {
    if (k !== 'image' || typeof val !== 'string' || !val.startsWith('data:')) return val
    const hash = createHash('sha1').update(val).digest('hex')
    if (!existsSync(join(pics, hash))) writeAtomic(join(pics, hash), val)
    return `picture:${hash}`
  })
  writeAtomic(join(versionsDir(id), `${n}.json`), stored)
  const meta = { n, at: Date.now(), name: (name ?? '').trim().slice(0, 60) || `Version ${n}`, screens: p.screens.length, elements: p.screens.reduce((a, s) => a + s.elements.length, 0) }
  return writeVersions(id, { list: [...v.list, meta], head: { n, sum: protoSum(p) } })
}

/**
 * Brings a saved version back as the work on screen. Unsaved changes are saved first as a version of their own, so
 * going back never loses anything; every version stays.
 */
export function restoreVersion(id: string, n: number): { prototype: Prototype; versions: ProtoVersions } {
  const cur = getPrototype(id)
  if (!cur) throw new Error('That prototype is gone.')
  let v = prototypeVersions(id)
  const meta = v.list.find((x) => x.n === n)
  if (!meta) throw new Error('That version is gone.')
  if (protoSum(cur) !== v.head?.sum) v = saveVersion(id, `Before going back to ${meta.name}`)
  const pics = join(versionsDir(id), 'pictures')
  const old = JSON.parse(readFileSync(join(versionsDir(id), `${n}.json`), 'utf8'), (k, val) => {
    if (k !== 'image' || typeof val !== 'string' || !val.startsWith('picture:')) return val
    try {
      return readFileSync(join(pics, val.slice(8)), 'utf8')
    } catch {
      return undefined
    }
  }) as Prototype
  const prototype = savePrototype({ ...old, id, chatId: cur.chatId, projectId: cur.projectId, createdAt: cur.createdAt, updatedAt: Date.now() } as Prototype)
  return { prototype, versions: writeVersions(id, { ...v, head: { n, sum: protoSum(prototype) } }) }
}

export function renameVersion(id: string, n: number, name: string): ProtoVersions {
  const v = prototypeVersions(id)
  const clean = name.trim().slice(0, 60)
  if (!clean) return v
  return writeVersions(id, { ...v, list: v.list.map((x) => (x.n === n ? { ...x, name: clean } : x)) })
}

// ── Set up: the pieces' settings read from what the user wrote each one does ──

const SETUP = `You set up a prototype's pieces from what the user wrote each one does, so they never have to learn the settings. For each piece you get its screen, id, kind, label, what is set now, and the user's words. Answer with JSON only: {"changes":[{"screen":"…","id":"…","set":{…}}],"said":"…"}, one change per piece whose settings should change.
Settings you can set (only what the words ask for; leave the rest as they are):
- job (pieces on a played screen): "solid" (the player stands on it and bumps into it), "pickup" (collected on touch), "hazard" (hurts on touch), "goal" (reaching it wins), or null (scenery, passed through).
- link: a screen's name. A button or box: where a click goes. A goal: where winning goes. The player: where losing all health goes.
- motion: "none", "pulse", "float", "spin", "blink", "shake", "slide-in", "fade-in", or "patrol" (moves back and forth across the screen, carrying what stands on it).
- controls (the player): "platformer" (run and jump) or "topdown" (walk in four directions, seen from above).
- count (a counter): {"from":n,"step":n,"every":ms} for a score or timer, with "on":"pickup" to count what is collected.
- fill (a bar, 0–100) and drain (a bar): "hit" (health: drops when the player is hurt) or "time" (runs down).
- sounds: [{"on":"pickup|hurt|click|win|lose|jump|appear","asset":"an id from the sounds list"}], the moments the words ask for a sound at (a coin that dings when collected: on pickup).
- label or role ("hero", "card", "cta", "text", "muted", "danger"): only when the words ask for a different text or look.
If the words ask for something these cannot do, set what comes closest and say what was left out in said (one short line); otherwise said is "".`

/**
 * Reads what the user wrote each piece does (only the notes that changed since the last set-up) and sets the pieces'
 * settings to match, in one call: the sounds it may use are the built-in ones and the library's best matches for the
 * notes (capped), not the whole library. Every note read is marked set up, so it is not read again until it changes.
 */
export async function setUpPrototype(id: string): Promise<SetUpResult> {
  const p = getPrototype(id)
  if (!p) throw new Error('That prototype is gone.')
  const pending = p.screens.flatMap((s) => s.elements.filter((e) => e.note?.trim() && e.note !== e.setUp).map((e) => ({ s, e })))
  if (!pending.length) return { prototype: p, said: '', done: [], unchanged: 0 }
  const library = listAssets().filter((a) => a.kind === 'sound' || a.kind === 'voice')
  const sounds = new Map(library.filter((a) => a.source === 'built-in').map((a) => [a.id, a]))
  for (const { e } of pending) for (const a of searchAssets(library, e.note!.split(/\s+/).filter((w) => w.length > 3).slice(0, 6).join(' ')).slice(0, 4)) sounds.set(a.id, a)
  for (const a of library.filter((x) => x.source !== 'built-in')) if (sounds.size < 30) sounds.set(a.id, a)
  const now = (e: Prototype['screens'][number]['elements'][number]): string =>
    [e.job && `job ${e.job}`, e.link && `link ${p.screens.find((s) => s.id === e.link)?.name ?? e.link}`, e.motion && `motion ${e.motion}`, e.controls && `controls ${e.controls}`, e.count && `count ${JSON.stringify(e.count)}`, e.drain && `drain ${e.drain}`, e.sounds?.length && `sounds ${e.sounds.map((x) => `${x.on}:${x.asset}`).join(',')}`].filter(Boolean).join(', ') || 'nothing yet'
  const input = [
    `Screens: ${p.screens.map((s) => `"${s.name}" (${s.kind === 'game' ? 'played' : 'app'})`).join(', ')}`,
    `Sounds: ${[...sounds.values()].map((a) => `${a.id} = ${a.name} (${a.about})`).join('; ')}`,
    'Pieces:',
    ...pending.map(({ s, e }) => `- screen "${s.name}" | id ${e.id} | ${e.kind} | label "${e.label}" | now: ${now(e)} | the user wrote: ${e.note}`)
  ].join('\n')
  const out = await oneJson(SETUP, input, 'prototype:setup')
  const ALLOWED = new Set(['job', 'link', 'motion', 'controls', 'count', 'fill', 'drain', 'sounds', 'label', 'role'])
  const changes = Array.isArray(out['changes']) ? (out['changes'] as Record<string, unknown>[]) : []
  const ops: ProtoOp[] = pending.map(({ s, e }) => {
    const c = changes.find((x) => x['id'] === e.id)
    const set = c && typeof c['set'] === 'object' && c['set'] ? (c['set'] as Record<string, unknown>) : {}
    const kept = Object.fromEntries(Object.entries(set).filter(([k]) => ALLOWED.has(k)))
    if (Array.isArray(kept['sounds'])) kept['sounds'] = (kept['sounds'] as Record<string, unknown>[]).filter((x) => sounds.has(String(x?.['asset'])))
    return { op: 'update', screen: s.id, id: e.id, ...kept, setUp: e.note }
  })
  const prototype = savePrototype({ ...applyProtoOps(p, ops), updatedAt: Date.now() })
  const report = setUpReport(p, prototype, pending.map(({ s, e }) => ({ screen: s.id, id: e.id })))
  return { prototype, said: typeof out['said'] === 'string' ? out['said'].slice(0, 300) : '', ...report }
}

/** Every prototype on disk. */
export function allPrototypes(): Prototype[] {
  if (!existsSync(dir())) return []
  return readdirSync(dir())
    .filter((n) => n.endsWith('.json'))
    .map((n) => getPrototype(n.slice(0, -5)))
    .filter((p): p is Prototype => !!p)
}

/** A chat's prototypes, newest first. */
export const prototypesOf = (chatId: string): Prototype[] => allPrototypes().filter((p) => p.chatId === chatId).sort((a, b) => b.updatedAt - a.updatedAt)

/**
 * Paints one screen's mockup with the user's image model: the screen in words (its style, colours and what is where)
 * and, when given, a picture of its outline for the model to follow. Billed to the user's key, so only on request.
 */
export async function paintScreen(id: string, screen: string, outline?: string): Promise<Prototype> {
  const p = getPrototype(id)
  if (!p) throw new Error('That prototype is gone.')
  const s = screenOf(p, screen)
  const image = await generateWithKey({ prompt: mockPrompt(p, s), size: mockSize(p.device), ...(outline && /^data:image\//.test(outline) ? { references: [outline] } : {}) })
  const now = getPrototype(id) ?? p
  const next: Prototype = { ...now, screens: now.screens.map((x) => (x.id === s.id ? { ...x, mock: { image, at: Date.now() }, showMock: true } : x)), updatedAt: Date.now() }
  savePrototype(next)
  prototypeChanged(next.id)
  return next
}

const GUIDE = `A prototype is screens that look like they work: buttons that click through to other screens, counters that tick, bars that drain, things that pulse or float. A game screen with a player is played for real: the player runs and jumps under gravity (or walks, seen from above), stands on solids, collects pickups, is hurt by hazards and wins at a goal. The user edits it by hand beside the chat; you draft it and change it with prototype_edit.
- Positions and sizes are % of the screen (x, y from the top left); rot turns an element clockwise in degrees (a tilted sign, a falling leaf). Keep elements inside 0–100 and leave margins; buttons at least 8 high on a phone.
- Kinds: box (a panel or a placeholder area), text (a heading or line), button (give it link: the screen it goes to), image (a picture; leave image empty for a placeholder), player (a game screen's character), counter (count: {from, step, every} in ms: a score that climbs, a timer that runs down with a negative step; or count.on: "pickup" to add step for each pickup, shown as "3 / 8"), bar (fill 0–100; drain: "time" to empty while playing, or "hit" for health that drops a third per hit).
- Game screens: give everything the player meets a job: solid (ground, ledges and walls it stands on and bumps into; give the floor and each ledge one), pickup (coins, gems), hazard (spikes, enemies; with motion patrol it walks back and forth), goal (the flag or door; link: the screen it leads to). Text and boxes without a job are scenery. The player's controls: "platformer" (run, jump with Space or ↑; a jump clears about a fifth of the screen's height, so keep ledges within that, and make a gap meant to be fallen into wider than the player) or "topdown"; its link is where it goes when it loses (falls off the bottom, or a hazard with no health left), else the screen starts over. Put the player standing on a solid.
- Roles colour an element from the palette: hero, card, cta (the main action), text, muted, danger.
- Motion while playing: pulse, float, spin, blink, shake, slide-in, fade-in, or patrol (back and forth: enemies, clouds).
- A first draft: 3–6 screens that tell the core loop (for a game: title, the play scene with the player, a HUD of counters and bars, pause, game over; for an app: its main screens and the buttons between them), every button linked, a palette and a style in a few words. Then say in a line or two what to try in Play and ask what to change.
- note is what a piece does in the user's words (their Set up reads it): keep theirs; when you make a piece, you may give it a short note of what it does. sounds play at a moment: [{"on":"pickup|hurt|click|win|lose|jump|appear","asset":"b-sfx-coin|b-sfx-jump|b-sfx-hurt|b-sfx-win|b-sfx-lose|b-sfx-click|b-sfx-power"}].
- Change only what is asked; never remove the user's elements unless asked. Names of screens can be used in place of ids.`

const ELEMENT = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    kind: { type: 'string', enum: ['box', 'text', 'button', 'image', 'player', 'counter', 'bar'] },
    label: { type: 'string', description: 'A board or grid: its rows one per line, cells split by spaces (drawn as a grid of cells).' },
    x: { type: 'number' },
    y: { type: 'number' },
    w: { type: 'number' },
    h: { type: 'number' },
    rot: { type: 'number', description: 'Turned clockwise in degrees (−180 to 180).' },
    role: { type: 'string', enum: ['hero', 'card', 'cta', 'text', 'muted', 'danger'] },
    link: { type: 'string', description: 'The screen (name or id) a click goes to.' },
    motion: { type: 'string', enum: ['none', 'pulse', 'float', 'spin', 'blink', 'shake', 'slide-in', 'fade-in', 'patrol'] },
    count: { type: 'object', properties: { from: { type: 'number' }, step: { type: 'number' }, every: { type: 'number' }, on: { type: 'string', enum: ['pickup'] } } },
    fill: { type: 'number' },
    drain: { type: 'string', enum: ['time', 'hit'] },
    job: { type: 'string', enum: ['solid', 'pickup', 'hazard', 'goal'], description: 'Game screens: what it does when the player meets it (none: scenery).' },
    controls: { type: 'string', enum: ['platformer', 'topdown'], description: 'The player: how it is steered.' },
    note: { type: 'string', description: 'What it does, in the user’s words.' },
    sounds: { type: 'array', items: { type: 'object', properties: { on: { type: 'string', enum: ['pickup', 'hurt', 'click', 'win', 'lose', 'jump', 'appear'] }, asset: { type: 'string' } } } }
  }
}

/** The prototype tools for a chat: make one, or change the chat's newest one. */
export function prototypeTools(chatId: string): LocalTool[] {
  return [
    {
      name: 'prototype_edit',
      description: 'Make or change the prototype beside this chat. ops apply in order: settings, add_screen, update_screen, remove_screen, add (elements to a screen), update (one element), remove (elements).',
      parameters: {
        type: 'object',
        properties: {
          new: { type: 'boolean', description: 'Start a new prototype (only when there is none, or the user asks for another).' },
          ops: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                op: { type: 'string', enum: ['settings', 'add_screen', 'update_screen', 'remove_screen', 'add', 'update', 'remove'] },
                screen: { type: 'string', description: 'The screen (name or id).' },
                flow: { type: 'string', description: 'add_screen and update_screen: the flow screen it is built from (its id).' },
                id: { type: 'string', description: 'add_screen: a short id; update: the element.' },
                name: { type: 'string' },
                title: { type: 'string' },
                kind: { type: 'string', enum: ['app', 'game', 'box', 'text', 'button', 'image', 'player', 'counter', 'bar'], description: 'A screen’s kind (app or game), or an element’s on update.' },
                device: { type: 'string', enum: ['phone', 'tablet', 'desktop', 'wide'] },
                palette: { type: 'array', items: { type: 'string' }, description: 'bg, surface, accent, text, muted (#rrggbb).' },
                style: { type: 'string', description: 'The look in a few words, for mockups.' },
                start: { type: 'string' },
                background: { type: 'string' },
                elements: { type: 'array', items: ELEMENT },
                ids: { type: 'array', items: { type: 'string' } },
                label: { type: 'string' },
                x: { type: 'number' },
                y: { type: 'number' },
                w: { type: 'number' },
                h: { type: 'number' },
                rot: { type: 'number' },
                job: { type: 'string', description: 'solid, pickup, hazard or goal; empty for scenery.' },
                controls: { type: 'string' },
                count: { type: 'object' },
                fill: { type: 'number' },
                drain: { type: 'string' },
                role: { type: 'string' },
                link: { type: 'string' },
                motion: { type: 'string' }
              },
              required: ['op']
            }
          }
        },
        required: ['ops']
      },
      label: () => 'Drawing the prototype…',
      run: async (args) => {
        try {
          const ops = (Array.isArray(args['ops']) ? args['ops'] : []) as ProtoOp[]
          let p = args['new'] ? null : (prototypesOf(chatId)[0] ?? null)
          // the flow comes first: a prototype is built from it (one started blank by hand needs none)
          if (!p && !flowsOf(chatId)[0]?.screens.length) throw new Error('A prototype is built from the flow, and this chat has none yet: open the flow capability, draw the flow with flow_edit, then make the prototype from it.')
          // a new one is named by what it is (the project it joins takes the name), never after the chat's first words
          if (!p && !ops.some((o) => o.op === 'settings' && o.title?.trim())) throw new Error('Give the new prototype its name first: a settings op with title (what is being made, e.g. the game’s name).')
          if (!p) {
            p = createPrototype({ chatId })
            // a new draft fills the empty first screen rather than leaving it
            const first = ops.find((o) => o.op === 'add_screen')
            if (first) p = { ...p, screens: [] as Prototype['screens'], start: '' }
          }
          let next = applyProtoOps(p, ops)
          if (!next.screens.length) throw new Error('The prototype needs at least one screen.')
          if (!next.screens.some((s) => s.id === next.start)) next = { ...next, start: next.screens[0]!.id }
          // a chat that makes a prototype is making something: it joins a project (named after it) when it is in none
          const projectId = joinProject(chatId, next.title)
          savePrototype(projectId ? { ...next, projectId } : next)
          prototypeChanged(next.id)
          // screens it made beyond the flow get their cards there
          adoptScreens(chatId)
          return { output: JSON.stringify({ saved: true, prototype: next.id, screens: next.screens.length }), run: { kind: 'prototype', title: `Prototype: ${next.title}`, output: `${next.screens.length} screen${next.screens.length === 1 ? '' : 's'}`, code: next.id } }
        } catch (e) {
          return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
        }
      }
    }
  ]
}

/**
 * What the capability gives a reply: the guide, what the prototype is built from (the brainstorm and the flow), the
 * prototype as it stands, and what it still lacks from the flow.
 */
export function prototypeGuide(chatId: string): string {
  const p = prototypesOf(chatId)[0]
  const board = getChat(chatId)?.board
  const flow = flowsOf(chatId)[0]
  const gap = p && flow?.screens.length ? protoGap(flow, p) : null
  return [
    GUIDE,
    board?.notes.length ? `The brainstorm (the user's own ideas):\n${boardNote(board)}` : '',
    flow?.screens.length ? `The flow to build from: one prototype screen per flow screen (add_screen with flow: the flow screen's id), and every way between screens made real: a button for a click, the goal for reaching the end, the player's link for losing. Steps (no screen) are not built: they happen in between, so a way into a step leads to the screen after it (for a check with two outcomes, pick the one that keeps the user playing).\n${compactFlow(flow)}` : '',
    p ? `The prototype now (the user may have changed it by hand):\n${compactPrototype(p)}` : '',
    gap && gapSize(gap) ? `What it still lacks from the flow (add only this when asked to update it; keep everything else as it is):\n${gapText(gap)}` : ''
  ]
    .filter(Boolean)
    .join('\n\n')
}

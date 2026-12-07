/**
 * A prototype: screens that look like they work (a game scene with a player that moves, menus, buttons that click
 * through, counters that tick) with no real logic behind them. One object feeds the panel, the play mode, the AI
 * that drafts and edits it, and the mockup painter. Positions and sizes are % of the screen, so a screen keeps its
 * layout at any size.
 */
import { SOUND_ONS, type SoundOn } from './assets'

export type Device = 'phone' | 'tablet' | 'desktop' | 'wide'

/** Width ÷ height of each device's screen. */
export const DEVICE_RATIO: Record<Device, number> = { phone: 9 / 19.5, tablet: 3 / 4, desktop: 16 / 10, wide: 16 / 9 }
export const DEVICES: { id: Device; name: string }[] = [
  { id: 'phone', name: 'Phone' },
  { id: 'tablet', name: 'Tablet' },
  { id: 'desktop', name: 'Desktop' },
  { id: 'wide', name: 'Wide (game)' }
]

export type ElementKind = 'box' | 'text' | 'button' | 'image' | 'player' | 'counter' | 'bar'
/** Which palette colour an element takes. */
export type Role = 'hero' | 'card' | 'cta' | 'text' | 'muted' | 'danger'
/** How an element moves while playing: a loop, an entrance, or (patrol) back and forth across the screen. */
export type Motion = 'none' | 'pulse' | 'float' | 'spin' | 'blink' | 'shake' | 'slide-in' | 'fade-in' | 'patrol'
/** What an element does in a game screen's play: the player stands on and bumps into solids, collects pickups, is hurt
 *  by hazards and wins at a goal (none: scenery, passed through). */
export type Job = 'solid' | 'pickup' | 'hazard' | 'goal'
/** How the player is steered: run and jump under gravity, or walk in four directions (seen from above). */
export type Controls = 'platformer' | 'topdown'

export interface ProtoElement {
  id: string
  kind: ElementKind
  label: string
  /** % of the screen */
  x: number
  y: number
  w: number
  h: number
  /** turned about its centre, in degrees (clockwise, −180 to 180); none when upright */
  rot?: number
  role?: Role
  /** a click (while playing) goes to this screen */
  link?: string
  motion?: Motion
  /** a picture (data URL): a sprite, a logo, a painted piece */
  image?: string
  /** a game screen: what it does when the player meets it */
  job?: Job
  /** the player: how it is steered (platformer when not set); its link is where it goes when it loses */
  controls?: Controls
  /** counter: where it starts and what it adds, every so many ms (a score that climbs, a timer that runs down) or for
   *  each pickup collected (on: 'pickup') */
  count?: { from: number; step: number; every: number; on?: 'pickup' }
  /** bar: how full (0–100), and whether it empties over time or a piece at a time when the player is hurt (health) */
  fill?: number
  drain?: 'time' | 'hit'
  /** what it does, in the user's words (Set up reads it and sets the settings above); a piece from the library comes with its own */
  note?: string
  /** the note as it was when it was last set up: a note that differs is waiting for Set up */
  setUp?: string
  /** sounds it plays, each at a moment (a library asset: a built-in one or the user's) */
  sounds?: { on: SoundOn; asset: string }[]
  /** the library asset it was placed from */
  asset?: string
}

export interface ProtoScreen {
  id: string
  name: string
  kind: 'app' | 'game'
  /** a colour (#rrggbb) or a palette role */
  background?: string
  elements: ProtoElement[]
  /** the painted mockup of this screen (a data URL), shown behind the outline when on */
  mock?: { image: string; at: number }
  showMock?: boolean
  /** the flow screen it was built from (shared/flow.ts), so a changed flow can be offered as an update */
  flowId?: string
  /** music that plays while the screen is on (a library asset) */
  music?: string
}

export interface Prototype {
  id: string
  title: string
  chatId?: string
  projectId?: string
  device: Device
  /** bg, surface, accent, text, muted */
  palette: [string, string, string, string, string]
  /** the look in words (for mockups): "cosy pixel art, soft greens", "flat, rounded, friendly" */
  style: string
  start: string
  screens: ProtoScreen[]
  /** its sound for each game moment (a library asset): played where a piece has none of its own, before the built-in tune */
  sounds?: Partial<Record<SoundOn, string>>
  createdAt: number
  updatedAt: number
}

/** One saved version of a prototype: its number, when, its name, and how big it was (for the versions menu). */
export interface ProtoVersion {
  n: number
  at: number
  name: string
  screens: number
  elements: number
}
/** A prototype's saved versions, oldest first, and the one the work on screen started from (with its fingerprint). */
export interface ProtoVersions {
  list: ProtoVersion[]
  head: { n: number; sum: string } | null
}

/**
 * A fingerprint of what a prototype holds (not when it was saved), to tell whether it differs from a saved version.
 * Pictures count by their size and ends, so a change is seen at once without hashing megabytes on every edit.
 */
export function protoSum(p: Prototype): string {
  const pic = (s: string): string => `${s.length}:${s.slice(30, 80)}:${s.slice(-50)}`
  const text = JSON.stringify({ ...p, createdAt: 0, updatedAt: 0 }, (k, v) => ((k === 'image') && typeof v === 'string' && v.length > 200 ? pic(v) : v))
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return `${(h >>> 0).toString(36)}${text.length.toString(36)}`
}

export const DEFAULT_PALETTE: Prototype['palette'] = ['#f4f4f5', '#ffffff', '#e8590c', '#111113', '#8a8a94']

let seq = 0
export const protoId = (p: string): string => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`

/** An angle in whole degrees, −180 to 180 (0: upright). */
export const normRot = (n: unknown): number => {
  const v = Math.round(Number(n))
  if (!Number.isFinite(v)) return 0
  const r = ((((v + 180) % 360) + 360) % 360) - 180
  return r === -180 ? 180 : r
}
const clampPct = (n: unknown, d: number): number => {
  const v = Number(n)
  return Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v * 10) / 10)) : d
}
const KINDS: ElementKind[] = ['box', 'text', 'button', 'image', 'player', 'counter', 'bar']
const ROLES: Role[] = ['hero', 'card', 'cta', 'text', 'muted', 'danger']
const MOTIONS: Motion[] = ['none', 'pulse', 'float', 'spin', 'blink', 'shake', 'slide-in', 'fade-in', 'patrol']
export const JOBS: Job[] = ['solid', 'pickup', 'hazard', 'goal']
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

export function newPrototype(title: string, opts: { chatId?: string; projectId?: string; device?: Device } = {}): Prototype {
  const first: ProtoScreen = { id: protoId('s'), name: 'Start', kind: 'app', elements: [] }
  const now = Date.now()
  return { id: protoId('p'), title: title.trim().slice(0, 80) || 'Prototype', ...(opts.chatId ? { chatId: opts.chatId } : {}), ...(opts.projectId ? { projectId: opts.projectId } : {}), device: opts.device ?? 'phone', palette: [...DEFAULT_PALETTE], style: '', start: first.id, screens: [first], createdAt: now, updatedAt: now }
}

/** An element from loose input (the AI's, or a form's), every field checked. */
export function cleanElement(a: Record<string, unknown>, old?: ProtoElement): ProtoElement {
  const kind = KINDS.includes(a['kind'] as ElementKind) ? (a['kind'] as ElementKind) : (old?.kind ?? 'box')
  const el: ProtoElement = {
    id: old?.id ?? (typeof a['id'] === 'string' && a['id'] ? String(a['id']).slice(0, 40) : protoId('e')),
    kind,
    label: a['label'] !== undefined ? String(a['label']).slice(0, 200) : (old?.label ?? ''),
    x: clampPct(a['x'], old?.x ?? 10),
    y: clampPct(a['y'], old?.y ?? 10),
    w: clampPct(a['w'], old?.w ?? (kind === 'player' ? 8 : 30)),
    h: clampPct(a['h'], old?.h ?? (kind === 'player' ? 8 : kind === 'text' || kind === 'counter' ? 6 : 10))
  }
  const rot = normRot(a['rot'] !== undefined ? a['rot'] : old?.rot)
  if (rot) el.rot = rot
  const role = a['role'] !== undefined ? a['role'] : old?.role
  if (ROLES.includes(role as Role)) el.role = role as Role
  const link = a['link'] !== undefined ? a['link'] : old?.link
  if (typeof link === 'string' && link) el.link = link
  const motion = a['motion'] !== undefined ? a['motion'] : old?.motion
  if (MOTIONS.includes(motion as Motion) && motion !== 'none') el.motion = motion as Motion
  const image = a['image'] !== undefined ? a['image'] : old?.image
  if (typeof image === 'string' && /^data:image\//.test(image) && image.length < 2_000_000) el.image = image
  const c = (a['count'] ?? old?.count) as Record<string, unknown> | undefined
  if (kind === 'counter') el.count = { from: Number(c?.['from'] ?? 0) || 0, step: Number(c?.['step'] ?? 1) || 0, every: Math.max(100, Number(c?.['every'] ?? 1000) || 1000), ...(c?.['on'] === 'pickup' ? { on: 'pickup' as const } : {}) }
  if (kind === 'bar') {
    el.fill = clampPct(a['fill'], old?.fill ?? 100)
    // drain: true was "empties over time" before a bar could also be health
    const drain = a['drain'] !== undefined ? a['drain'] : old?.drain
    if (drain === 'hit') el.drain = 'hit'
    else if (drain === 'time' || drain === true) el.drain = 'time'
  }
  const job = a['job'] !== undefined ? a['job'] : old?.job
  if (kind !== 'player' && JOBS.includes(job as Job)) el.job = job as Job
  const controls = a['controls'] !== undefined ? a['controls'] : old?.controls
  if (kind === 'player' && controls === 'topdown') el.controls = 'topdown'
  const text = (k: 'note' | 'setUp'): void => {
    const v = a[k] !== undefined ? a[k] : old?.[k]
    if (typeof v === 'string' && v.trim()) el[k] = v.trim().slice(0, 400)
  }
  text('note')
  text('setUp')
  const sounds = a['sounds'] !== undefined ? a['sounds'] : old?.sounds
  if (Array.isArray(sounds)) {
    const list = (sounds as Record<string, unknown>[]).filter((x) => x && SOUND_ONS.includes(x['on'] as SoundOn) && typeof x['asset'] === 'string' && x['asset']).map((x) => ({ on: x['on'] as SoundOn, asset: String(x['asset']).slice(0, 40) }))
    if (list.length) el.sounds = list.slice(0, 8)
  }
  const asset = a['asset'] !== undefined ? a['asset'] : old?.asset
  if (typeof asset === 'string' && asset) el.asset = asset.slice(0, 40)
  return el
}

export type ProtoOp =
  | { op: 'settings'; title?: string; device?: Device; palette?: string[]; style?: string; start?: string; sounds?: Partial<Record<SoundOn, string | null>> }
  | { op: 'add_screen'; id?: string; name: string; kind?: 'app' | 'game'; background?: string; elements?: Record<string, unknown>[]; after?: string; flow?: string }
  | { op: 'update_screen'; screen: string; name?: string; kind?: 'app' | 'game'; background?: string; showMock?: boolean; flow?: string; music?: string | null }
  | { op: 'remove_screen'; screen: string }
  | { op: 'add'; screen: string; elements: Record<string, unknown>[] }
  | { op: 'update'; screen: string; id: string; [k: string]: unknown }
  | { op: 'remove'; screen: string; ids: string[] }

/** Finds a screen by id or name. */
export function screenOf(p: Prototype, ref: unknown): ProtoScreen {
  const k = String(ref ?? '')
  const s = p.screens.find((x) => x.id === k) ?? p.screens.find((x) => x.name.toLowerCase() === k.toLowerCase())
  if (!s) throw new Error(`No screen "${k}". Screens: ${p.screens.map((x) => `${x.name} (${x.id})`).join(', ')}.`)
  return s
}

/** Applies edits to a copy and returns it (the original is left as it was, for undo). Links to a removed screen go. */
export function applyProtoOps(p: Prototype, ops: ProtoOp[]): Prototype {
  const next: Prototype = { ...p, palette: [...p.palette] as Prototype['palette'], screens: p.screens.map((s) => ({ ...s, elements: s.elements.map((e) => ({ ...e })) })) }
  const linkOf = (s: string): string => {
    const t = next.screens.find((x) => x.id === s) ?? next.screens.find((x) => x.name.toLowerCase() === s.toLowerCase())
    return t?.id ?? s
  }
  // the start screen is settled last, so a draft may name a screen it adds later
  let start: string | undefined
  for (const o of ops) {
    if (o.op === 'settings') {
      if (typeof o.title === 'string' && o.title.trim()) next.title = o.title.trim().slice(0, 80)
      if (o.device && DEVICE_RATIO[o.device]) next.device = o.device
      if (Array.isArray(o.palette)) o.palette.slice(0, 5).forEach((c, i) => isColor(c) && (next.palette[i] = c))
      if (typeof o.style === 'string') next.style = o.style.slice(0, 400)
      if (o.start) start = o.start
      if (o.sounds && typeof o.sounds === 'object') {
        const sounds = { ...(next.sounds ?? {}) }
        for (const [on, id] of Object.entries(o.sounds)) {
          if (!SOUND_ONS.includes(on as SoundOn)) continue
          if (typeof id === 'string' && id) sounds[on as SoundOn] = id.slice(0, 40)
          else delete sounds[on as SoundOn]
        }
        if (Object.keys(sounds).length) next.sounds = sounds
        else delete next.sounds
      }
    } else if (o.op === 'add_screen') {
      const s: ProtoScreen = { id: o.id && !next.screens.some((x) => x.id === o.id) ? String(o.id).slice(0, 40) : protoId('s'), name: String(o.name || `Screen ${next.screens.length + 1}`).slice(0, 60), kind: o.kind === 'game' ? 'game' : 'app', elements: [], ...(isColor(o.background) ? { background: o.background } : {}), ...(typeof o.flow === 'string' && o.flow ? { flowId: o.flow.slice(0, 40) } : {}) }
      s.elements = (o.elements ?? []).map((e) => cleanElement(e))
      const at = o.after ? next.screens.indexOf(screenOf(next, o.after)) + 1 : next.screens.length
      next.screens.splice(at, 0, s)
    } else if (o.op === 'update_screen') {
      const s = screenOf(next, o.screen)
      if (typeof o.name === 'string' && o.name.trim()) s.name = o.name.trim().slice(0, 60)
      if (o.kind === 'app' || o.kind === 'game') s.kind = o.kind
      if (o.background === '') delete s.background
      else if (isColor(o.background)) s.background = o.background
      if (typeof o.showMock === 'boolean') s.showMock = o.showMock
      if (typeof o.flow === 'string' && o.flow) s.flowId = o.flow.slice(0, 40)
      if (o.music === null || o.music === '') delete s.music
      else if (typeof o.music === 'string') s.music = o.music.slice(0, 40)
    } else if (o.op === 'remove_screen') {
      if (next.screens.length <= 1) throw new Error('A prototype keeps at least one screen.')
      const s = screenOf(next, o.screen)
      next.screens = next.screens.filter((x) => x.id !== s.id)
      for (const x of next.screens) for (const e of x.elements) if (e.link === s.id) delete e.link
      if (next.start === s.id) next.start = next.screens[0]!.id
    } else if (o.op === 'add') {
      const s = screenOf(next, o.screen)
      s.elements.push(...(o.elements ?? []).map((e) => cleanElement(e)))
    } else if (o.op === 'update') {
      const s = screenOf(next, o.screen)
      const i = s.elements.findIndex((e) => e.id === o.id || e.label.toLowerCase() === String(o.id).toLowerCase())
      if (i < 0) throw new Error(`No element "${o.id}" on ${s.name}.`)
      const { op: _op, screen: _s, id: _id, ...patch } = o
      s.elements[i] = cleanElement(patch, s.elements[i])
    } else if (o.op === 'remove') {
      const s = screenOf(next, o.screen)
      s.elements = s.elements.filter((e) => !o.ids.includes(e.id))
    }
  }
  if (start) next.start = screenOf(next, start).id
  // links name screens the AI may have written by name: point them at ids
  for (const s of next.screens) for (const e of s.elements) if (e.link) e.link = linkOf(e.link)
  next.updatedAt = Date.now()
  return next
}

/** The prototype in a few lines per screen, for the AI to read before it changes it (no pictures). */
export function compactPrototype(p: Prototype): string {
  const name = (id?: string): string => (id ? (p.screens.find((s) => s.id === id)?.name ?? id) : '')
  return [
    `"${p.title}" · ${p.device} · palette ${p.palette.join(' ')}${p.style ? ` · style: ${p.style}` : ''} · starts on ${name(p.start)}`,
    ...p.screens.map((s) =>
      [
        `Screen ${s.name} (${s.id}, ${s.kind}${s.background ? `, bg ${s.background}` : ''}${s.mock ? ', painted' : ''}):`,
        ...s.elements.map(
          (e) =>
            `  - ${e.id} ${e.kind} "${e.label}" at ${e.x},${e.y} size ${e.w}×${e.h}${e.rot ? ` turned ${e.rot}°` : ''}${e.role ? ` ${e.role}` : ''}${e.link ? ` → ${name(e.link)}` : ''}${e.motion ? ` moves:${e.motion}` : ''}${e.image ? ' [picture]' : ''}${e.job ? ` job:${e.job}` : ''}${e.controls ? ` controls:${e.controls}` : ''}${e.count ? (e.count.on === 'pickup' ? ` counts ${e.count.from}+${e.count.step} per pickup` : ` counts ${e.count.from}+${e.count.step}/${e.count.every}ms`) : ''}${e.fill !== undefined ? ` ${e.fill}%${e.drain === 'hit' ? ' health' : e.drain ? ' draining' : ''}` : ''}`
        )
      ].join('\n')
    )
  ].join('\n')
}

/** A screen described in words, for the image model: what is where, in the prototype's style and colours. */
export function mockPrompt(p: Prototype, s: ProtoScreen): string {
  const where = (e: ProtoElement): string => {
    const cx = e.x + e.w / 2
    const cy = e.y + e.h / 2
    return `${cy < 33 ? 'top' : cy > 66 ? 'bottom' : 'middle'} ${cx < 33 ? 'left' : cx > 66 ? 'right' : 'centre'}`
  }
  const what: Record<ElementKind, string> = { box: 'panel', text: 'heading', button: 'button', image: 'picture', player: 'the player character', counter: 'a number display', bar: 'a meter bar' }
  return [
    `A finished-looking ${s.kind === 'game' ? 'video game screen' : 'app screen'} mockup for "${p.title}", screen "${s.name}", ${p.device === 'phone' ? 'portrait phone' : p.device === 'tablet' ? 'portrait tablet' : 'landscape'} layout.`,
    p.style ? `Style: ${p.style}.` : '',
    `Colours: background ${p.palette[0]}, surfaces ${p.palette[1]}, accent ${p.palette[2]}, text ${p.palette[3]}.`,
    `Layout (follow the attached outline exactly where it gives one): ${s.elements.map((e) => `${what[e.kind]} "${e.label}" at the ${where(e)}${e.rot ? `, tilted ${Math.abs(e.rot)}° ${e.rot > 0 ? 'clockwise' : 'anticlockwise'}` : ''}`).join('; ') || 'an empty screen'}.`,
    'No device frame, no hands, no watermark. Keep lettering to the few labels named; leave other text out.'
  ]
    .filter(Boolean)
    .join(' ')
}

/** The image size that fits a device. */
export const mockSize = (d: Device): string => (d === 'phone' || d === 'tablet' ? '1024x1536' : '1536x1024')

// ── a screen in words: what is on it and what can happen there (the flow card's details) ──

const many = (n: number, word: string): string => (n === 1 || /s$/i.test(word) ? word : `${word}s`)
/** A label that says something in words (not only a symbol such as ● or ⚑), else nothing. */
const wordy = (label: string): string => (/\p{L}/u.test(label) ? label.trim() : '')

/** What can happen on a screen, each with the kind of thing it is (its icon). */
export type FactKind = 'move' | 'collect' | 'hazard' | 'goal' | 'health' | 'count' | 'lose'
export interface ScreenFacts {
  /** what is on it: alike things counted (a label in words, else its job, else nothing) */
  items: { kind: ElementKind; label: string; n: number }[]
  can: { kind: FactKind; text: string }[]
}

/**
 * A prototype screen told in short lines: what is on it (alike things counted) and what can happen on it (run and jump,
 * collect 8 coins, 3 thorns hurt, reach the flag to win, health drops when hurt, losing goes to …).
 */
export function screenFacts(s: ProtoScreen, screens: ProtoScreen[]): ScreenFacts {
  const items: ScreenFacts['items'] = []
  for (const e of s.elements) {
    const label = wordy(e.label) || e.job || ''
    if (e.kind === 'box' && !label) continue
    const same = items.find((x) => x.kind === e.kind && x.label === label)
    if (same) same.n++
    else items.push({ kind: e.kind, label, n: 1 })
  }
  const can: ScreenFacts['can'] = []
  const of = (job: Job): ProtoElement[] => s.elements.filter((e) => e.job === job)
  const word = (es: ProtoElement[], fallback: string): string => (wordy(es[0]?.label ?? '') || fallback).toLowerCase()
  const player = s.elements.find((e) => e.kind === 'player')
  if (player) can.push({ kind: 'move', text: player.controls === 'topdown' ? 'Walk around' : 'Run and jump' })
  const pickups = of('pickup')
  if (pickups.length) can.push({ kind: 'collect', text: `Collect ${pickups.length} ${many(pickups.length, word(pickups, 'pickup'))}` })
  const hazards = of('hazard')
  if (hazards.length) can.push({ kind: 'hazard', text: `${hazards.length} ${many(hazards.length, word(hazards, 'hazard'))} ${hazards.length === 1 ? 'hurts' : 'hurt'}` })
  const goal = of('goal')[0]
  if (goal) can.push({ kind: 'goal', text: `Reach the ${wordy(goal.label).toLowerCase() || 'goal'} to win` })
  for (const b of s.elements.filter((e) => e.kind === 'bar' && e.drain)) can.push({ kind: 'health', text: b.drain === 'hit' ? `${wordy(b.label) || 'Health'} drops when hurt` : `${wordy(b.label) || 'The bar'} runs down over time` })
  for (const c of s.elements.filter((e) => e.kind === 'counter' && e.count?.on === 'pickup')) can.push({ kind: 'count', text: `${wordy(c.label) || 'A counter'} counts what is collected` })
  const lost = player?.link ? screens.find((x) => x.id === player.link)?.name : undefined
  if (lost) can.push({ kind: 'lose', text: `Losing goes to ${lost}` })
  return { items, can }
}

/** One kind of thing that still looks made by AI, and where each one is (for the finishing pass). */
export interface FinishGroup {
  id: 'buttons' | 'panels' | 'pieces' | 'pictures' | 'words' | 'sounds'
  label: string
  items: { screen: string; screenName: string; id: string; label: string }[]
  /** sounds: how many moments still play a built-in tune */
  left?: number
}

const wordCount = (t: string): number => t.trim().split(/\s+/).filter(Boolean).length

/**
 * What still gives a prototype away as AI-made before it ships: interface and pieces still drawn in code (no picture of
 * their own yet), empty picture frames, words that read like help text (a sentence of more than twelve words), and game
 * moments still on built-in tunes. Only the groups with something left come back, in the order to finish them.
 */
export function finishingPass(p: Prototype, moments: SoundOn[]): FinishGroup[] {
  const groups: FinishGroup[] = [
    { id: 'buttons', label: 'Buttons drawn in code', items: [] },
    { id: 'panels', label: 'Panels drawn in code', items: [] },
    { id: 'pieces', label: 'Pieces drawn in code', items: [] },
    { id: 'pictures', label: 'Empty pictures', items: [] },
    { id: 'words', label: 'Reads like help text', items: [] }
  ]
  const into = (id: FinishGroup['id'], s: ProtoScreen, e: ProtoElement): void => void groups.find((g) => g.id === id)!.items.push({ screen: s.id, screenName: s.name, id: e.id, label: e.label.trim() || KIND_LABEL[e.kind] })
  for (const s of p.screens) {
    // a painted mockup stands in for the whole screen's look
    if (s.mock && s.showMock !== false) continue
    for (const e of s.elements) {
      if ((e.kind === 'text' || e.kind === 'button') && wordCount(e.label) > 12) into('words', s, e)
      if (e.image) continue
      if (e.kind === 'button') into('buttons', s, e)
      else if (e.kind === 'image') into('pictures', s, e)
      else if (e.kind === 'player' || (e.kind === 'box' && e.job)) into('pieces', s, e)
      else if (e.kind === 'box') into('panels', s, e)
    }
  }
  const left = moments.filter((on) => !p.sounds?.[on]).length
  const out = groups.filter((g) => g.items.length)
  if (left) out.push({ id: 'sounds', label: 'Built-in sounds', items: [], left })
  return out
}
const KIND_LABEL: Record<ElementKind, string> = { box: 'Box', text: 'Text', button: 'Button', image: 'Picture', player: 'Player', counter: 'Counter', bar: 'Bar' }

/** What Set up gives back: the prototype, what it did piece by piece, how many it left as they were, and what it
 *  could not do (the AI's one line). */
export interface SetUpResult {
  prototype: Prototype
  done: string[]
  unchanged: number
  said: string
}

const JOB_WORDS: Record<Job, string> = { solid: 'solid', pickup: 'collected on touch', hazard: 'hurts', goal: 'wins when reached' }

/**
 * What Set up did, piece by piece, read from the pieces before and after (never from the AI's own account of it):
 * "Coin: collected on touch, dings on pickup". Pieces it left as they were are counted, not listed.
 */
export function setUpReport(before: Prototype, after: Prototype, pieces: { screen: string; id: string }[]): { done: string[]; unchanged: number } {
  const find = (p: Prototype, ref: { screen: string; id: string }): ProtoElement | undefined => p.screens.find((s) => s.id === ref.screen)?.elements.find((e) => e.id === ref.id)
  const screenName = (id: string): string => after.screens.find((s) => s.id === id)?.name ?? id
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  const done: string[] = []
  let unchanged = 0
  for (const ref of pieces) {
    const a = find(before, ref)
    const b = find(after, ref)
    if (!a || !b) continue
    const what: string[] = []
    if (!same(a.job, b.job)) what.push(b.job ? JOB_WORDS[b.job] : 'scenery')
    if (!same(a.link, b.link)) what.push(b.link ? `goes to ${screenName(b.link)}` : 'goes nowhere')
    if (!same(a.motion, b.motion)) what.push(b.motion && b.motion !== 'none' ? b.motion : 'still')
    if (!same(a.controls, b.controls)) what.push(b.controls === 'topdown' ? 'walks, seen from above' : 'runs and jumps')
    if (!same(a.count, b.count)) what.push(b.count?.on === 'pickup' ? 'counts pickups' : 'counts')
    if (!same(a.drain, b.drain)) what.push(b.drain === 'hit' ? 'drops when hurt' : b.drain === 'time' ? 'runs down' : 'stays full')
    if (!same(a.fill, b.fill)) what.push(`${b.fill ?? 100}% full`)
    if (!same(a.sounds, b.sounds)) what.push(b.sounds?.length ? `sound on ${b.sounds.map((x) => x.on).join(', ')}` : 'no sound')
    if (!same(a.label, b.label)) what.push(`reads “${b.label}”`)
    if (!same(a.role, b.role)) what.push(`looks ${b.role ?? 'plain'}`)
    if (what.length) done.push(`${a.label.trim() || a.kind}: ${what.join(', ')}`)
    else unchanged++
  }
  return { done, unchanged }
}

/**
 * A label's font size that fits its box (a CSS length in the screen's units: cqh, cqw): as big as its height allows
 * for its kind, and never wider than the box. A label that would need a smaller size on one line wraps between its
 * words, onto as many lines as the box is tall enough for (text up to four, other pieces two), at the size that
 * reads best; so a square on a small board shows its whole label, never "a …".
 */
export function labelFont(e: Pick<ProtoElement, 'kind' | 'label' | 'w' | 'h'>, extra = 0): string {
  const text = e.kind === 'text'
  const cap = Math.max(1.4, Math.min(e.h * (text ? 0.55 : 0.38), text ? 9 : 4.6))
  const grid = gridOf(e.label)
  // a board: each cell as big as its share of the box allows
  if (grid) return `min(${round((e.h * 0.6) / grid.length)}cqh, ${round((e.w * 0.6) / grid[0]!.length)}cqw)`
  // lines the label breaks itself: as many lines as it has, sized by the longest
  const lines = e.label.trim().split('\n')
  if (lines.length > 1) {
    const longest = Math.max(1, ...lines.map((l) => l.trim().length))
    return `min(${round(cap)}cqh, ${round((e.h * 0.9) / (lines.length * 1.15))}cqh, ${round((e.w * 0.95) / (longest * 0.6 + 0.8))}cqw)`
  }
  const words = e.label.trim().split(/\s+/).filter(Boolean)
  const chars = e.label.trim().length + extra
  if (!chars) return `${cap}cqh`
  const longest = Math.max(1, ...words.map((w) => w.length))
  // an average letter is about 0.6em wide, and the label has 0.4em of padding on each side
  const across = (n: number): number => Math.max(longest, Math.ceil(chars / n)) * 0.6 + 0.8
  const sizes: string[] = []
  for (let n = 1; n <= (text ? 4 : 2) && n <= words.length; n++) sizes.push(`min(${round(cap)}cqh, ${round((e.h * 0.9) / (n * 1.15))}cqh, ${round((e.w * 0.95) / across(n))}cqw)`)
  return sizes.length > 1 ? `max(${sizes.join(', ')})` : sizes[0]!
}
const round = (n: number): number => Math.round(n * 100) / 100

/**
 * A label written as rows (a puzzle board, a calendar): two or more lines with the same number of cells, split by
 * spaces. It is drawn as a grid of cells, never run together on one line.
 */
export function gridOf(label: string): string[][] | null {
  const rows = label.trim().split('\n').map((l) => l.trim().split(/\s+/).filter(Boolean)).filter((r) => r.length)
  if (rows.length < 2 || rows.length > 16) return null
  const cols = rows[0]!.length
  return cols >= 2 && cols <= 16 && rows.every((r) => r.length === cols) ? rows : null
}

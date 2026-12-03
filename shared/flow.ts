/**
 * A project's flow: its screens and what moves the user from one to the next (a game's title → click Play → level 1 →
 * reach the flag → level 2; an app's sign-in → tap Continue → home), and the steps that happen in between with no
 * screen of their own (load the level, save, lives left?). Made from the brainstorm, it is what the
 * prototype is built from: each prototype screen remembers the flow screen it came from, and what the prototype is
 * still missing from the flow is worked out here (protoGap), so the user is offered an update when the flow changes.
 * One object feeds the flow map, the AI's tool and the tests.
 */

import type { Prototype } from './prototype'

/** An app screen, a screen that is played, or a step that happens with no screen of its own (loading, saving, a check). */
export type FlowKind = 'app' | 'game' | 'step'
const KINDS: FlowKind[] = ['app', 'game', 'step']
const kindOf = (k: unknown): FlowKind | undefined => (KINDS.includes(k as FlowKind) ? (k as FlowKind) : undefined)

export interface FlowScreen {
  id: string
  name: string
  kind: FlowKind
  /** what is on it (or, for a step, what happens), in a few words */
  note?: string
  /**
   * Where it sits when it is out of the order (made on an empty spot, or left with no way in by a delete): it stays put
   * there instead of jumping into the rows, until a way from the order leads to it.
   */
  at?: { x: number; y: number }
  /** How far the user moved it from where the rows put it (it keeps that place as the rows change round it). */
  nudge?: { x: number; y: number }
}

/** Whether the prototype builds it: steps happen between screens and have none of their own. */
export const isScreen = (s: FlowScreen): boolean => s.kind !== 'step'

/** One way from a screen to another, named by what the user does (click Play, reach the flag, lose all health). */
export interface FlowLink {
  id: string
  from: string
  to: string
  action: string
}

export interface Flow {
  id: string
  title: string
  chatId?: string
  projectId?: string
  /** where it begins */
  start: string
  screens: FlowScreen[]
  links: FlowLink[]
  createdAt: number
  updatedAt: number
}

export type FlowOp =
  | { op: 'settings'; title?: string; start?: string }
  | { op: 'add_screen'; id?: string; name: string; kind?: FlowKind; note?: string; at?: { x: number; y: number } }
  | { op: 'update_screen'; screen: string; name?: string; kind?: FlowKind; note?: string; at?: { x: number; y: number } | null; nudge?: { x: number; y: number } | null }
  | { op: 'arrange' }
  | { op: 'remove_screen'; screen: string }
  | { op: 'link'; from: string; to: string; action: string }
  | { op: 'update_link'; id: string; action?: string; from?: string; to?: string }
  | { op: 'unlink'; id: string }

let seq = 0
const flowId = (p: string): string => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`

export function newFlow(title: string, opts: { chatId?: string; projectId?: string } = {}): Flow {
  const now = Date.now()
  return { id: flowId('f'), title: title.trim().slice(0, 80) || 'Flow', ...(opts.chatId ? { chatId: opts.chatId } : {}), ...(opts.projectId ? { projectId: opts.projectId } : {}), start: '', screens: [], links: [], createdAt: now, updatedAt: now }
}

/** Finds a screen by id or by name (any case). */
export function flowScreenOf(f: Flow, ref: unknown): FlowScreen {
  const r = String(ref ?? '').trim()
  const s = f.screens.find((x) => x.id === r) ?? f.screens.find((x) => x.name.toLowerCase() === r.toLowerCase())
  if (!s) throw new Error(`No screen "${r}" in the flow. Screens: ${f.screens.map((x) => x.name).join(', ') || 'none yet'}.`)
  return s
}

const spot = (p: unknown): { x: number; y: number } | undefined => {
  const q = p as { x?: unknown; y?: unknown } | null | undefined
  return q && Number.isFinite(q.x) && Number.isFinite(q.y) ? { x: Math.round(q.x as number), y: Math.round(q.y as number) } : undefined
}

/** Applies edits in order, to a copy (the original stays as it was, for undo). Names can stand in for ids. */
export function applyFlowOps(f: Flow, ops: FlowOp[]): Flow {
  const next: Flow = { ...f, screens: f.screens.map((s) => ({ ...s })), links: f.links.map((l) => ({ ...l })) }
  let start: string | undefined
  for (const o of ops) {
    if (o.op === 'settings') {
      if (o.title?.trim()) next.title = o.title.trim().slice(0, 80)
      if (o.start) start = o.start
    } else if (o.op === 'add_screen') {
      const name = String(o.name ?? '').trim().slice(0, 60) || `Screen ${next.screens.length + 1}`
      if (next.screens.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is a screen "${name}" already.`)
      const id = o.id && /^[\w-]{1,40}$/.test(o.id) && !next.screens.some((s) => s.id === o.id) ? o.id : flowId('s')
      next.screens.push({ id, name, kind: kindOf(o.kind) ?? 'app', ...(o.note?.trim() ? { note: o.note.trim().slice(0, 160) } : {}), ...(spot(o.at) ? { at: spot(o.at)! } : {}) })
    } else if (o.op === 'update_screen') {
      const s = flowScreenOf(next, o.screen)
      if (o.name?.trim()) s.name = o.name.trim().slice(0, 60)
      const kind = kindOf(o.kind)
      if (kind) s.kind = kind
      if (o.at === null) delete s.at
      else if (spot(o.at)) s.at = spot(o.at)!
      if (o.nudge === null) delete s.nudge
      else if (spot(o.nudge)) s.nudge = spot(o.nudge)!
      if (o.note !== undefined) {
        if (o.note.trim()) s.note = o.note.trim().slice(0, 160)
        else delete s.note
      }
    } else if (o.op === 'arrange') {
      // back to where the rows put them: every place the user gave a card in the order is let go
      for (const s of next.screens) delete s.nudge
    } else if (o.op === 'remove_screen') {
      const s = flowScreenOf(next, o.screen)
      next.screens = next.screens.filter((x) => x.id !== s.id)
      next.links = next.links.filter((l) => l.from !== s.id && l.to !== s.id)
    } else if (o.op === 'link') {
      const from = flowScreenOf(next, o.from).id
      const to = flowScreenOf(next, o.to).id
      const action = String(o.action ?? '').trim().slice(0, 60) || 'go on'
      const same = next.links.find((l) => l.from === from && l.to === to && l.action.toLowerCase() === action.toLowerCase())
      if (!same) next.links.push({ id: flowId('l'), from, to, action })
      // a screen a way from the order now leads to joins the order (it leaves its own spot)
      const target = next.screens.find((s) => s.id === to)
      if (target?.at && !next.screens.find((s) => s.id === from)?.at) delete target.at
    } else if (o.op === 'update_link') {
      const l = next.links.find((x) => x.id === o.id)
      if (!l) throw new Error(`No link "${o.id}" in the flow.`)
      if (o.action?.trim()) l.action = o.action.trim().slice(0, 60)
      if (o.from) l.from = flowScreenOf(next, o.from).id
      if (o.to) l.to = flowScreenOf(next, o.to).id
    } else if (o.op === 'unlink') {
      next.links = next.links.filter((x) => x.id !== o.id)
    }
  }
  if (start) next.start = flowScreenOf(next, start).id
  if (!next.screens.some((s) => s.id === next.start)) next.start = next.screens[0]?.id ?? ''
  next.updatedAt = Date.now()
  return next
}

/** The flow in a few lines, for the AI to read before it changes it or builds from it. */
export function compactFlow(f: Flow): string {
  const name = (id: string): string => f.screens.find((s) => s.id === id)?.name ?? id
  return [
    `Flow "${f.title}" (${f.id}), starts at ${f.start ? name(f.start) : 'nothing yet'}`,
    ...f.screens.map((s) => {
      const out = f.links.filter((l) => l.from === s.id).map((l) => `${l.action} → ${name(l.to)}`)
      return `- ${s.id} ${s.kind === 'step' ? 'step (no screen)' : s.kind} "${s.name}"${s.note ? `: ${s.note}` : ''}${out.length ? ` | ${out.join('; ')}` : ''}`
    })
  ].join('\n')
}

// ── layout: screens in rows top to bottom (each a step further from the start), branches side by side ──

export const CARD_W = 168
export const CARD_H = 112
const GAP_X = 56
const GAP_Y = 84

export interface FlowLayout {
  /** each screen's top-left: rows centred on x = 0 from the start down; a screen with its own spot sits there */
  at: Record<string, { x: number; y: number }>
  /** the box round every screen */
  box: { x: number; y: number; w: number; h: number }
  /** links that lead back up (to a screen already passed: Try again, Resume): drawn round the side */
  back: Set<string>
}

/**
 * Rows by the longest way from the start along links that lead on (not back), so a screen sits below everything that
 * leads to it; each row ordered by where the screens leading to it sit, then centred on x = 0 (so rows stay put when
 * another row grows). Screens with a spot of their own sit there, outside the rows.
 */
export function layoutFlow(f: Flow): FlowLayout {
  const ids = f.screens.filter((s) => !s.at).map((s) => s.id)
  const order = f.start && ids.includes(f.start) ? [f.start, ...ids.filter((i) => i !== f.start)] : ids
  // links that lead back: found by a walk from the start (then from any screen not reached)
  const back = new Set<string>()
  const state = new Map<string, 1 | 2>()
  const walk = (id: string): void => {
    state.set(id, 1)
    for (const l of f.links.filter((x) => x.from === id)) {
      if (l.to === id || state.get(l.to) === 1) back.add(l.id)
      else if (!state.has(l.to)) walk(l.to)
    }
    state.set(id, 2)
  }
  for (const id of order) if (!state.has(id)) walk(id)
  const placed = new Set(ids)
  const on = f.links.filter((l) => !back.has(l.id) && placed.has(l.from) && placed.has(l.to))
  // rows: the longest way to each screen
  const row = new Map<string, number>(order.map((id) => [id, 0]))
  for (let pass = 0; pass < ids.length; pass++) {
    let moved = false
    for (const l of on) {
      const r = (row.get(l.from) ?? 0) + 1
      if (r > (row.get(l.to) ?? 0)) {
        row.set(l.to, r)
        moved = true
      }
    }
    if (!moved) break
  }
  const rows: string[][] = []
  for (const id of order) (rows[row.get(id) ?? 0] ??= []).push(id)
  const at: FlowLayout['at'] = {}
  const col = new Map<string, number>()
  rows.forEach((r, i) => {
    if (i > 0) {
      const pull = (id: string): number => {
        const from = on.filter((l) => l.to === id).map((l) => col.get(l.from) ?? 0)
        return from.length ? from.reduce((a, b) => a + b, 0) / from.length : 0
      }
      r.sort((a, b) => pull(a) - pull(b))
    }
    r.forEach((id, k) => col.set(id, k - (r.length - 1) / 2))
  })
  rows.forEach((r, i) => r.forEach((id) => (at[id] = { x: (col.get(id) ?? 0) * (CARD_W + GAP_X) - CARD_W / 2, y: i * (CARD_H + GAP_Y) })))
  for (const s of f.screens) {
    if (s.at) at[s.id] = s.at
    // a card the user moved keeps that place from where the rows put it
    else if (s.nudge && at[s.id]) at[s.id] = { x: at[s.id]!.x + s.nudge.x, y: at[s.id]!.y + s.nudge.y }
  }
  const pts = Object.values(at)
  const x0 = Math.min(0, ...pts.map((p) => p.x))
  const y0 = Math.min(0, ...pts.map((p) => p.y))
  const x1 = Math.max(0, ...pts.map((p) => p.x + CARD_W))
  const y1 = Math.max(0, ...pts.map((p) => p.y + CARD_H))
  return { at, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, back }
}

// ── deleting: only the screens picked; what came after them stays where it was ──

/** Every screen reached from the start (by any way, back ones too), leaving out the given screens. */
function reached(f: Flow, gone: Set<string>): Set<string> {
  const seen = new Set<string>()
  const go = (id: string): void => {
    if (seen.has(id) || gone.has(id) || !f.screens.some((s) => s.id === id)) return
    seen.add(id)
    for (const l of f.links) if (l.from === id) go(l.to)
  }
  go(f.start)
  return seen
}

/**
 * The edits that delete screens, as one change. Whatever is left with no way from the start keeps the place it had on
 * the map, instead of jumping into the rows.
 */
export function deleteOps(f: Flow, ids: string[]): FlowOp[] {
  const all = [...new Set(ids)].filter((id) => f.screens.some((s) => s.id === id))
  const ops: FlowOp[] = all.map((id) => ({ op: 'remove_screen', screen: id }))
  const rest = applyFlowOps(f, ops)
  const still = reached(rest, new Set())
  const was = layoutFlow(f).at
  for (const s of rest.screens) if (!still.has(s.id) && !s.at && was[s.id]) ops.push({ op: 'update_screen', screen: s.id, at: was[s.id]! })
  return ops
}

// ── moving a screen in the order: dragged onto a way on, it goes in between; dropped above the start, it starts ──

/** A place a screen can be moved to: into a way on (between from and to), or first (it becomes where the flow starts). */
export type FlowSlot = { from: string; to: string } | { first: true }

/**
 * Taking a screen out of the order: its ways on go and the screens before it are joined to the ones after it, each by
 * the way that led into it (the gap closes); its ways back stay with it. Where it starts passes on when it leaves.
 */
function detachOps(f: Flow, id: string): { ops: FlowOp[]; joins: { from: string; to: string; action: string }[]; start: string } {
  const back = layoutFlow(f).back
  const on = f.links.filter((l) => !back.has(l.id))
  const ins = on.filter((l) => l.to === id)
  const outs = on.filter((l) => l.from === id)
  const joins: { from: string; to: string; action: string }[] = []
  for (const i of ins)
    for (const o of outs)
      if (i.from !== o.to && !f.links.some((l) => l.from === i.from && l.to === o.to) && !joins.some((j) => j.from === i.from && j.to === o.to)) joins.push({ from: i.from, to: o.to, action: i.action })
  return { ops: [...ins, ...outs].map((l): FlowOp => ({ op: 'unlink', id: l.id })), joins, start: f.start === id ? (outs[0]?.to ?? id) : f.start }
}

/** The places a screen can be moved to: each way on once it is taken out, and first (unless it starts already). */
export function flowSlots(f: Flow, id: string): FlowSlot[] {
  const { ops, joins } = detachOps(f, id)
  const without = applyFlowOps(f, [...ops, ...joins.map((j): FlowOp => ({ op: 'link', ...j }))])
  const back = layoutFlow(without).back
  const slots: FlowSlot[] = without.links.filter((l) => !back.has(l.id) && l.from !== id && l.to !== id).map((l) => ({ from: l.from, to: l.to }))
  return f.start === id ? slots : [{ first: true }, ...slots]
}

/** The edits that move a screen into a slot, as one change (null: it is there already). */
export function moveScreenOps(f: Flow, id: string, slot: FlowSlot): FlowOp[] | null {
  const back = layoutFlow(f).back
  const on = f.links.filter((l) => !back.has(l.id))
  if ('first' in slot) {
    if (f.start === id) return null
  } else if (slot.from === id || slot.to === id || (on.some((l) => l.from === slot.from && l.to === id) && on.some((l) => l.from === id && l.to === slot.to))) return null
  const { ops, joins, start } = detachOps(f, id)
  // a way it already has (a way back that now leads on) is kept, never doubled by a new one
  const has = (from: string, to: string): boolean => f.links.some((l) => l.from === from && l.to === to && !ops.some((o) => o.op === 'unlink' && o.id === l.id))
  if ('first' in slot) return [...ops, ...joins.map((j): FlowOp => ({ op: 'link', ...j })), ...(has(id, f.start) ? [] : [{ op: 'link', from: id, to: f.start, action: 'go on' } as FlowOp]), { op: 'settings', start: id }]
  // the way it goes into: one already there is taken out; one the closing gap would make is simply not made
  const made = joins.find((j) => j.from === slot.from && j.to === slot.to)
  const gap = made ?? f.links.find((l) => !back.has(l.id) && l.from === slot.from && l.to === slot.to)
  if (!gap) return null
  return [
    ...ops,
    ...joins.filter((j) => j !== made).map((j): FlowOp => ({ op: 'link', ...j })),
    ...(made ? [] : [{ op: 'unlink', id: (gap as FlowLink).id } as FlowOp]),
    ...(has(slot.from, id) ? [] : [{ op: 'link', from: slot.from, to: id, action: gap.action } as FlowOp]),
    ...(has(id, slot.to) ? [] : [{ op: 'link', from: id, to: slot.to, action: 'go on' } as FlowOp]),
    ...(start !== f.start ? [{ op: 'settings', start } as FlowOp] : [])
  ]
}

// ── the prototype built from the flow: what it still lacks ──

export interface ProtoGap {
  /** flow screens with no prototype screen yet */
  add: FlowScreen[]
  /** ways between screens the prototype has no element for yet (a button, a goal, the player losing) */
  links: { link: FlowLink; from: string; to: string }[]
}

/**
 * The ways from screen to screen, going through the steps between them (level → lose all health → lives left? → no →
 * game over): each named by what the user did on the screen it leaves, so the prototype gets one element for it. A way
 * that comes back to the screen it left (lives left → restart the level, saved → the next level) is that screen's own
 * business (a played screen restarts by itself; its next levels are the prototype's own screens), so it is left out.
 */
export function screenWays(f: Flow): FlowLink[] {
  const byId = new Map(f.screens.map((s) => [s.id, s]))
  const ways: FlowLink[] = []
  for (const l of f.links) {
    const from = byId.get(l.from)
    if (!from || !isScreen(from)) continue
    const seen = new Set<string>()
    const reach = (id: string): void => {
      const s = byId.get(id)
      if (!s || seen.has(id)) return
      seen.add(id)
      if (isScreen(s)) {
        if (id !== l.from && !ways.some((w) => w.from === l.from && w.to === id && w.action === l.action)) ways.push({ ...l, to: id })
      } else for (const o of f.links.filter((x) => x.from === id)) reach(o.to)
    }
    reach(l.to)
  }
  return ways
}

/**
 * What the prototype lacks from the flow: screens it does not have (matched by the flow screen each came from, else by
 * name) and ways between screens that no element on the screen leads along. What the prototype has beyond the flow or
 * names differently (a generic Level drawn as Fern Hollow, the user's own screens, decorations) never counts.
 */
export function protoGap(f: Flow, p: Prototype): ProtoGap {
  const match = new Map<string, string>()
  const screens = f.screens.filter(isScreen)
  for (const s of screens) {
    const hit = p.screens.find((x) => x.flowId === s.id) ?? p.screens.find((x) => !x.flowId && x.name.toLowerCase() === s.name.toLowerCase())
    if (hit) match.set(s.id, hit.id)
  }
  const name = (id: string): string => f.screens.find((s) => s.id === id)?.name ?? id
  const add = screens.filter((s) => !match.has(s.id))
  const links = screenWays(f).flatMap((l) => {
    const from = p.screens.find((x) => x.id === match.get(l.from))
    const to = match.get(l.to)
    return from && to && from.elements.some((e) => e.link === to) ? [] : [{ link: l, from: name(l.from), to: name(l.to) }]
  })
  return { add, links }
}

export const gapSize = (g: ProtoGap): number => g.add.length + g.links.length

/** The gap in words, for the ask that updates the prototype. */
export function gapText(g: ProtoGap): string {
  return [
    ...g.add.map((s) => `- add the ${s.kind} screen "${s.name}" (flow screen ${s.id})${s.note ? `: ${s.note}` : ''}`),
    ...g.links.map((l) => `- on "${l.from}", a way to "${l.to}": ${l.link.action}`)
  ].join('\n')
}

// ── saved versions of a flow (each a file of its own, with a small index for the menu) ──

export interface FlowVersion {
  n: number
  at: number
  name: string
  screens: number
  ways: number
}
export interface FlowVersions {
  list: FlowVersion[]
  head: { n: number; sum: string } | null
}

/** A fingerprint of what a flow holds (not when it was saved), to tell whether it differs from a saved version. */
export function flowSum(f: Flow): string {
  const text = JSON.stringify({ ...f, createdAt: 0, updatedAt: 0 })
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return `${(h >>> 0).toString(36)}${text.length.toString(36)}`
}

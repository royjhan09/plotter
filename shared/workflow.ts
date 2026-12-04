/**
 * Workflows: how something gets made, step by step, as a diagram (the Workflow mapper draws it in a chat; you can
 * edit it by hand). Every change, the mapper's or yours, is one numbered op in the workflow's log, so the mapper is
 * told only what changed since it last looked, never the whole diagram again. Shared by the main process (the store,
 * the mapper's tools) and the window (the panel, which plays the ops as they arrive).
 */

export type WorkflowNodeKind = 'start' | 'step' | 'decision' | 'manual' | 'wait' | 'end'

export const NODE_KINDS: { kind: WorkflowNodeKind; label: string }[] = [
  { kind: 'start', label: 'Start' },
  { kind: 'step', label: 'Step' },
  { kind: 'manual', label: 'By hand' },
  { kind: 'decision', label: 'Decision' },
  { kind: 'wait', label: 'Waiting' },
  { kind: 'end', label: 'End' }
]

/** About how long, how much, how good, and how many times a step is done (a back-and-forth repeats). */
export interface WorkflowMeasures {
  minutes?: number
  cost?: number
  /** 1 (poor) to 5 (excellent). */
  quality?: number
  qualityWhy?: string
  repeats?: number
  /** Where each number came from (a number without one is an estimate). */
  from?: Partial<Record<MeasureField, MeasureFrom>>
  /** Where the numbers from the web were found. */
  sources?: MeasureSource[]
}

export type MeasureField = 'minutes' | 'cost' | 'quality' | 'repeats'
export const MEASURE_FIELDS: MeasureField[] = ['minutes', 'cost', 'quality', 'repeats']
/** estimate: the mapper's own; web: looked up (with a source); yours: the user typed it or told the mapper. */
export type MeasureFrom = 'estimate' | 'web' | 'yours'
export interface MeasureSource {
  field: MeasureField
  title: string
  url: string
}
export const FIELD_NAME: Record<MeasureField, string> = { minutes: 'time', cost: 'cost', quality: 'quality', repeats: 'repeats' }
/** Where a step's number came from. */
export const fromOf = (m: WorkflowMeasures | undefined, f: MeasureField): MeasureFrom => m?.from?.[f] ?? 'estimate'
/** How many of a copy's numbers are estimates, from the web, or the user's own. */
export function measureOrigins(c: WorkflowCopy): Record<MeasureFrom, number> {
  const out: Record<MeasureFrom, number> = { estimate: 0, web: 0, yours: 0 }
  for (const n of c.nodes) for (const f of MEASURE_FIELDS) if (n.measures?.[f] !== undefined) out[fromOf(n.measures, f)]++
  return out
}
/**
 * The user changed some numbers by hand: those are theirs now (and no longer from a web page). Fields not changed
 * keep where they came from.
 */
export function markYours(before: WorkflowMeasures | undefined, next: WorkflowMeasures): WorkflowMeasures {
  const changed = MEASURE_FIELDS.filter((f) => next[f] !== undefined && next[f] !== before?.[f])
  if (!changed.length) return next
  const from = { ...(before?.from ?? {}), ...(next.from ?? {}) }
  for (const f of changed) from[f] = 'yours'
  const sources = (next.sources ?? before?.sources ?? []).filter((s) => !changed.includes(s.field))
  return { ...next, from, ...(sources.length ? { sources } : { sources: undefined }) }
}

export type WorkflowIdeaKind = 'app' | 'tool' | 'buy' | 'process' | 'merge' | 'new-path'

export const IDEA_KINDS: Record<WorkflowIdeaKind, string> = {
  app: 'App or AI tool',
  tool: 'Software tool',
  buy: 'Something to buy',
  process: 'A different way of working',
  merge: 'Merge steps',
  'new-path': 'A different path'
}

/** A way to make a step faster, cheaper or better, and what it would change. */
export interface WorkflowIdea {
  id: string
  kind: WorkflowIdeaKind
  name: string
  why: string
  link?: string
  effect?: { minutes?: number; cost?: number; quality?: number }
  /** What it changes in other steps (a later one made unnecessary, merged into this one, or quicker or cheaper). */
  affects?: IdeaAffect[]
}

/** remove: the step is no longer needed; merge: it is folded into the idea's step; numbers: it gets new numbers. */
export type AffectChange = 'remove' | 'merge' | 'numbers'
export interface IdeaAffect {
  step: string
  change: AffectChange
  note?: string
  effect?: { minutes?: number; cost?: number; quality?: number }
}

/** A way to do a step well (a tool, a trick), for a situation, and where it was learned. */
export interface StepTip {
  text: string
  when?: string
  source?: { title: string; url: string; at?: number }
}

/** Who works a step besides people: you yourself, or Plotter's roles (their ids); none means Plotter. */
export const YOU = 'you'

export interface WorkflowNode {
  id: string
  label: string
  kind: WorkflowNodeKind
  /** People outside Plotter who do it (a client, a supplier). */
  who?: string
  /** Who does it in Plotter: role ids (several answer together), or YOU for a step done by hand; unset: Plotter. */
  roles?: string[]
  /** Ways to do it well, each for its situation. */
  tips?: StepTip[]
  tool?: string
  note?: string
  measures?: WorkflowMeasures
  ideas?: WorkflowIdea[]
  /** Set only when you dragged it: then it stays where you put it. */
  pos?: { x: number; y: number }
}

export interface WorkflowEdge {
  id: string
  from: string
  to: string
  label?: string
  /** A back-and-forth (goes back to an earlier step). */
  loop?: boolean
  /** What taking this way gives up (a decision's ways compared). */
  tradeoff?: string
}

/** One version of the workflow: yours, the common way, or a plan to try. */
export interface WorkflowCopy {
  id: string
  name: string
  /** Made from this copy. */
  from?: string
  about?: string
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  /** Real numbers, once the plan was tried. */
  tried?: WorkflowMeasures
  /** The ideas put into this copy (Try it), and the steps each changed (to warn when two change the same step). */
  applied?: { idea: string; name: string; steps: string[] }[]
}

/** A change, as made (before it is numbered). */
export type WorkflowEdit =
  | { op: 'add'; copyId: string; node: WorkflowNode }
  | { op: 'update'; copyId: string; nodeId: string; patch: Partial<Omit<WorkflowNode, 'id'>> }
  | { op: 'remove'; copyId: string; nodeId: string }
  | { op: 'connect'; copyId: string; edge: WorkflowEdge }
  | { op: 'disconnect'; copyId: string; edgeId: string }
  | { op: 'edge'; copyId: string; edgeId: string; patch: { label?: string; loop?: boolean; tradeoff?: string } }
  | { op: 'move'; copyId: string; nodeId: string; pos: { x: number; y: number } | null }
  | { op: 'copy'; copyId: string; from?: string; name: string; about?: string }
  | { op: 'copyMeta'; copyId: string; name?: string; about?: string; tried?: WorkflowMeasures; applied?: WorkflowCopy['applied'] }
  | { op: 'removeCopy'; copyId: string }
  | { op: 'goal'; title?: string; goal?: string }
  /** Undo or redo: the whole workflow went back (or forward) to how it was at version `to` (only Plotter makes it). */
  | { op: 'restore'; to: number; redo?: boolean; label?: string }

/** A change as kept in the log: numbered, who made it, and what it replaced (to say what changed). */
export type WorkflowOp = WorkflowEdit & { n: number; at: number; by: 'role' | 'user'; before?: Partial<WorkflowNode> & { edge?: WorkflowEdge; edges?: WorkflowEdge[] } }

export interface Workflow {
  id: string
  title: string
  goal: string
  chatId?: string
  projectId?: string
  companyId?: string
  copies: WorkflowCopy[]
  /** The newest changes (older ones are dropped; n keeps counting). */
  log: WorkflowOp[]
  /** The number of the last change: the workflow's version. */
  version: number
  /** For new ids: s1, e1, c1 … */
  seq: number
  createdAt: number
  updatedAt: number
  /** Times it was followed while doing the work (newest last, capped at RUN_CAP): beside the map, never in its log. */
  runs?: FollowRun[]
}

export interface WorkflowTotals {
  steps: number
  minutes: number
  cost: number
  /** Average quality of the measured steps (0: none measured). */
  quality: number
  /** The weakest step's quality (0: none measured). */
  weakest: number
  measured: number
}

export interface WorkflowSummary {
  id: string
  title: string
  goal: string
  chatId?: string
  chatTitle?: string
  projectId?: string
  companyId?: string
  copies: { id: string; name: string; totals: WorkflowTotals }[]
  updatedAt: number
}

/** The ops kept in a workflow's log. */
export const LOG_CAP = 400

// ---------------------------------------------------------------- following a workflow while doing the work

/** One step as it went while following. */
export interface FollowStep {
  state: 'doing' | 'done' | 'skipped'
  startedAt?: number
  doneAt?: number
  /** The way taken out of it. */
  way?: string
  /** Notes written while doing it (by you or the role that answered). */
  notes?: { text: string; at: number; by: string }[]
}

/** Following one copy of a workflow in a chat: where you are, how each step went, what was done off the map. */
export interface FollowRun {
  id: string
  copyId: string
  chatId?: string
  startedAt: number
  endedAt?: number
  /** The step you are on (null: finished or not started). */
  at: string | null
  steps: Record<string, FollowStep>
  offMap: { text: string; at: number; after?: string }[]
}

/** A change to a run, from the Next step card, the diagram or the reply's follow tools. */
export type FollowChange =
  | { kind: 'start'; copyId: string; chatId?: string }
  | { kind: 'move'; runId: string; state?: 'done' | 'skipped'; way?: string; to?: string }
  | { kind: 'note'; runId: string; text: string; by: string; nodeId?: string }
  | { kind: 'off'; runId: string; text: string }
  | { kind: 'end'; runId: string }

export const RUN_CAP = 20
const NOTES_PER_STEP = 30
const OFF_MAP_CAP = 60

/** The ways out of a step, with where each goes. */
export function waysOut(c: WorkflowCopy, nodeId: string): { edge: WorkflowEdge; to: WorkflowNode }[] {
  return c.edges.filter((e) => e.from === nodeId).flatMap((edge) => {
    const to = c.nodes.find((n) => n.id === edge.to)
    return to ? [{ edge, to }] : []
  })
}

/** Where following starts: the first step after Start (or the first step there is). */
export function firstStep(c: WorkflowCopy): WorkflowNode | undefined {
  const start = c.nodes.find((n) => n.kind === 'start')
  if (start) return waysOut(c, start.id)[0]?.to ?? c.nodes.find((n) => n.kind !== 'start')
  const targets = new Set(c.edges.map((e) => e.to))
  return c.nodes.find((n) => !targets.has(n.id)) ?? c.nodes[0]
}

/** A new run on a copy, on its first step. */
export function newRun(id: string, c: WorkflowCopy, now: number, chatId?: string): FollowRun {
  const first = firstStep(c)
  return { id, copyId: c.id, ...(chatId ? { chatId } : {}), startedAt: now, at: first?.id ?? null, steps: first ? { [first.id]: { state: 'doing', startedAt: now } } : {}, offMap: [] }
}

/**
 * Moves a run on: the step it is on is done or skipped (by a way out when given), and it goes to that way's step, the
 * only way out, or a step picked (to: go there freely). Reaching End (or nowhere left) finishes it.
 */
export function moveRun(run: FollowRun, c: WorkflowCopy, m: { state?: 'done' | 'skipped'; way?: string; to?: string; now: number }): FollowRun {
  const next: FollowRun = clone(run)
  const cur = next.at
  if (cur && m.state) next.steps[cur] = { ...(next.steps[cur] ?? { state: 'doing' }), state: m.state, doneAt: m.now, ...(m.way ? { way: m.way } : {}) }
  let to: string | undefined = m.to && c.nodes.some((n) => n.id === m.to) ? m.to : undefined
  if (!to && cur && m.state) {
    const ways = waysOut(c, cur)
    to = (m.way ? ways.find((w) => w.edge.id === m.way) : ways.length === 1 ? ways[0] : undefined)?.to.id
  }
  if (!to) return next
  const node = c.nodes.find((n) => n.id === to)!
  if (node.kind === 'end') {
    next.steps[to] = { state: 'done', doneAt: m.now }
    next.at = null
    next.endedAt = m.now
    return next
  }
  next.at = to
  const was = next.steps[to]
  next.steps[to] = { ...(was ?? {}), state: 'doing', startedAt: was?.startedAt ?? m.now }
  delete next.endedAt
  return next
}

export function noteRun(run: FollowRun, nodeId: string, text: string, by: string, now: number): FollowRun {
  const next: FollowRun = clone(run)
  const st = next.steps[nodeId] ?? { state: 'doing' as const }
  st.notes = [...(st.notes ?? []), { text: text.trim().slice(0, 600), at: now, by }].slice(-NOTES_PER_STEP)
  next.steps[nodeId] = st
  return next
}

export function offMapRun(run: FollowRun, text: string, now: number): FollowRun {
  const next: FollowRun = clone(run)
  next.offMap = [...next.offMap, { text: text.trim().slice(0, 400), at: now, ...(run.at ? { after: run.at } : {}) }].slice(-OFF_MAP_CAP)
  return next
}

/** A way's words as a choice: its situation, or the step it goes to. */
export const wayLabel = (w: { edge: WorkflowEdge; to: WorkflowNode }): string => w.edge.label || w.to.label

/** How to guide a chat that follows a workflow: fixed, so it is sent with the cached instructions (followNote says where it is). */
export const FOLLOW_GUIDE = 'Guide the user through this step in a short reply that ends with the choice in front of them (the chips under the chat offer the ways on, Skip and Something else). When the step is yours or another AI role\'s, offer to do it and do it once they say yes. The user’s chips record themselves (a message like "Done: …", "Skipped …" or "Off the map: …" is already recorded, and Now is where they are). Otherwise record progress with follow_step when a step gets done or skipped in the chat (which way), follow_note for something worth keeping about this step, and follow_off when the user does something the map does not have: that is fine, never steer them back; offer to add it as a step when it looks like it belongs.'

/**
 * What a chat following a workflow is told each reply: where it is and what comes next, never the whole map (it is
 * sent after the history, so the fixed instructions stay cached). roleName: a role id's name.
 */
export function followNote(wf: Workflow, run: FollowRun, roleName: (id: string) => string): string {
  const c = copyOf(wf, run.copyId)
  if (!c) return ''
  const name = (id: string): string => c.nodes.find((n) => n.id === id)?.label ?? id
  const done = Object.entries(run.steps).filter(([, s]) => s.state === 'done' || s.state === 'skipped').map(([id, s]) => `${name(id)}${s.state === 'skipped' ? ' (skipped)' : ''}`)
  const lines = [`You are following the workflow "${wf.title}"${wf.goal ? ` (goal: ${wf.goal})` : ''} with the user${c.name && wf.copies.length > 1 ? `, its version "${c.name}"` : ''}.`]
  if (done.length) lines.push(`Done so far: ${done.slice(-12).join(', ')}${done.length > 12 ? ` and ${done.length - 12} before` : ''}.`)
  const node = run.at ? c.nodes.find((n) => n.id === run.at) : undefined
  if (!node) {
    lines.push('It is finished. Help with what the user asks; if they want to go again, they can start it again.')
    return lines.join('\n')
  }
  const doers = (node.roles ?? []).map((r) => (r === YOU ? 'the user, by hand' : roleName(r)))
  lines.push(`Now: "${node.label}"${node.kind === 'decision' ? ' (a decision)' : node.kind === 'manual' ? ' (done by hand)' : node.kind === 'wait' ? ' (waiting)' : ''}. Done by: ${doers.length ? doers.join(', ') : 'Plotter (you)'}${node.who ? `, with ${node.who}` : ''}${node.tool ? `. Tool: ${node.tool}` : ''}.`)
  if (node.note) lines.push(`About it: ${node.note}`)
  for (const t of (node.tips ?? []).slice(0, 5)) lines.push(`Tip: ${t.text}${t.when ? ` (when ${t.when})` : ''}${t.source ? ` [from ${t.source.title}]` : ''}`)
  const notes = run.steps[node.id]?.notes ?? []
  for (const n of notes.slice(-3)) lines.push(`Note on it so far: ${n.text}`)
  const ways = waysOut(c, node.id)
  if (ways.length > 1) lines.push(`Ways on: ${ways.map((w) => `${wayLabel(w)} → "${w.to.label}"${w.edge.tradeoff ? ` (gives up: ${w.edge.tradeoff})` : ''}`).join('; ')}.`)
  else if (ways.length === 1) {
    const after = waysOut(c, ways[0]!.to.id)[0]?.to
    lines.push(`Next: "${ways[0]!.to.label}"${after ? `, then "${after.label}"` : ''}.`)
  } else lines.push('This is the last step.')
  return lines.join('\n')
}

// ---------------------------------------------------------------- applying changes

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T

export function copyOf(wf: Workflow, copyId?: string): WorkflowCopy | undefined {
  return wf.copies.find((c) => c.id === copyId) ?? (copyId ? undefined : wf.copies[0])
}

/** Applies one change to a workflow (in place). Returns what it replaced, or null when it does not apply. */
export function applyEdit(wf: Workflow, e: WorkflowEdit): WorkflowOp['before'] | null {
  // an undo is not an edit: Plotter puts the saved state back itself (main/workflow.ts)
  if (e.op === 'restore') return null
  if (e.op === 'goal') {
    // the old name is kept (a mapper session named after its workflow follows a new name only if it still had the old one)
    const was = wf.title
    if (typeof e.title === 'string' && e.title.trim()) wf.title = e.title.trim().slice(0, 120)
    if (typeof e.goal === 'string') wf.goal = e.goal.trim().slice(0, 600)
    return wf.title !== was ? { label: was } : {}
  }
  if (e.op === 'copy') {
    if (wf.copies.some((c) => c.id === e.copyId)) return null
    const src = e.from ? wf.copies.find((c) => c.id === e.from) : undefined
    wf.copies.push({ id: e.copyId, name: e.name.slice(0, 60) || 'Plan', ...(e.from ? { from: e.from } : {}), ...(e.about ? { about: e.about.slice(0, 400) } : {}), nodes: src ? clone(src.nodes) : [], edges: src ? clone(src.edges) : [] })
    return {}
  }
  const c = wf.copies.find((x) => x.id === e.copyId)
  if (!c) return null
  switch (e.op) {
    case 'copyMeta':
      if (e.name?.trim()) c.name = e.name.trim().slice(0, 60)
      if (typeof e.about === 'string') c.about = e.about.slice(0, 400)
      if (e.tried) c.tried = { ...c.tried, ...e.tried }
      if (Array.isArray(e.applied)) c.applied = e.applied.slice(0, 40)
      return {}
    case 'removeCopy':
      if (wf.copies.length < 2) return null
      wf.copies = wf.copies.filter((x) => x.id !== c.id)
      return {}
    case 'add':
      if (!e.node.id || c.nodes.some((n) => n.id === e.node.id)) return null
      // a step always has a name and a kind (whoever made it)
      c.nodes.push({ ...clone(e.node), label: String(e.node.label ?? '').trim().slice(0, 80) || 'Step', kind: NODE_KINDS.some((k) => k.kind === e.node.kind) ? e.node.kind : 'step' })
      return {}
    case 'update': {
      const n = c.nodes.find((x) => x.id === e.nodeId)
      if (!n) return null
      const before: Partial<WorkflowNode> = {}
      for (const k of Object.keys(e.patch) as (keyof WorkflowNode)[]) (before as Record<string, unknown>)[k] = n[k] === undefined ? null : clone(n[k])
      Object.assign(n, clone(e.patch))
      for (const k of Object.keys(n) as (keyof WorkflowNode)[]) if (n[k] === null || n[k] === '') delete n[k]
      if (!n.label) n.label = (before.label as string) || 'Step'
      if (!n.kind) n.kind = 'step'
      return before
    }
    case 'remove': {
      const n = c.nodes.find((x) => x.id === e.nodeId)
      if (!n) return null
      const edges = c.edges.filter((x) => x.from === n.id || x.to === n.id)
      c.nodes = c.nodes.filter((x) => x.id !== n.id)
      c.edges = c.edges.filter((x) => x.from !== n.id && x.to !== n.id)
      return { ...clone(n), edges }
    }
    case 'connect':
      if (!c.nodes.some((n) => n.id === e.edge.from) || !c.nodes.some((n) => n.id === e.edge.to)) return null
      if (c.edges.some((x) => x.id === e.edge.id || (x.from === e.edge.from && x.to === e.edge.to))) return null
      c.edges.push(clone(e.edge))
      return {}
    case 'disconnect': {
      const ed = c.edges.find((x) => x.id === e.edgeId)
      if (!ed) return null
      c.edges = c.edges.filter((x) => x.id !== e.edgeId)
      return { edge: ed }
    }
    case 'edge': {
      const ed = c.edges.find((x) => x.id === e.edgeId)
      if (!ed) return null
      const before = clone(ed)
      if (typeof e.patch.label === 'string') {
        if (e.patch.label.trim()) ed.label = e.patch.label.trim().slice(0, 60)
        else delete ed.label
      }
      if (typeof e.patch.loop === 'boolean') {
        if (e.patch.loop) ed.loop = true
        else delete ed.loop
      }
      if (typeof e.patch.tradeoff === 'string') {
        if (e.patch.tradeoff.trim()) ed.tradeoff = e.patch.tradeoff.trim().slice(0, 160)
        else delete ed.tradeoff
      }
      return { edge: before }
    }
    case 'move': {
      const n = c.nodes.find((x) => x.id === e.nodeId)
      if (!n) return null
      if (e.pos) n.pos = { x: Math.round(e.pos.x), y: Math.round(e.pos.y) }
      else delete n.pos
      return {}
    }
  }
}

/** Plays logged ops onto a workflow (the window's copy, as they arrive). Skips ones it already has. */
export function applyOps(wf: Workflow, ops: WorkflowOp[]): Workflow {
  const next = clone(wf)
  for (const op of ops) {
    if (op.n <= next.version) continue
    applyEdit(next, op)
    next.version = op.n
  }
  return next
}

// ---------------------------------------------------------------- totals

export function totals(c: WorkflowCopy): WorkflowTotals {
  let minutes = 0
  let cost = 0
  let q = 0
  let qn = 0
  let weakest = 0
  let measured = 0
  for (const n of c.nodes) {
    const m = n.measures
    if (!m) continue
    const times = Math.max(1, m.repeats ?? 1)
    if (m.minutes !== undefined || m.cost !== undefined || m.quality !== undefined) measured++
    minutes += (m.minutes ?? 0) * times
    cost += (m.cost ?? 0) * times
    if (m.quality) {
      q += m.quality
      qn++
      weakest = weakest ? Math.min(weakest, m.quality) : m.quality
    }
  }
  return { steps: c.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end').length, minutes, cost, quality: qn ? Math.round((q / qn) * 10) / 10 : 0, weakest, measured }
}

export function minutesLabel(m: number): string {
  if (!m) return '0m'
  // under a minute in seconds (20s), short times with their seconds (2m 30s)
  if (m < 1) return `${Math.max(1, Math.round(m * 60))}s`
  if (m < 10) {
    const whole = Math.floor(m)
    const sec = Math.round((m - whole) * 60)
    return sec === 0 ? `${whole}m` : sec === 60 ? `${whole + 1}m` : `${whole}m ${sec}s`
  }
  if (m < 60) return `${Math.round(m)}m`
  if (m < 60 * 24) return `${Math.round((m / 60) * 10) / 10}h`
  return `${Math.round((m / 60 / 8) * 10) / 10} work days`
}

export const costLabel = (c: number): string => `$${c >= 100 ? Math.round(c).toLocaleString() : Math.round(c * 100) / 100}`

/** A link's label as a tone: a yes-way (green), a no-way (orange), or plain. */
export function edgeTone(label?: string): '' | 'yes' | 'no' {
  if (!label) return ''
  if (/^\s*(yes|ok|okay|done|pass(ed)?|approved?|good|correct|complete)\b/i.test(label)) return 'yes'
  if (/^\s*(no|not|fail(ed)?|reject(ed)?|redo|fix|wrong|missing)\b/i.test(label)) return 'no'
  return ''
}

// ---------------------------------------------------------------- what one of the mapper's changes did

/** What a tool card of the mapper shows: the steps it changed and what that did to one run's time and cost. */
export interface WorkflowRunSummary {
  id: string
  copy?: string
  steps: { label: string; what: string; fresh?: boolean; gone?: boolean }[]
  /** Steps changed beyond those listed. */
  more: number
  /** One run's time and cost before and after (only once something is measured). */
  before?: { minutes: number; cost: number }
  after?: { minutes: number; cost: number }
}

const RUN_STEPS_MAX = 4

export function runSummary(id: string, before: Workflow, after: Workflow, ops: WorkflowOp[]): WorkflowRunSummary {
  const copyId = ops.map((o) => ('copyId' in o ? o.copyId : '')).find(Boolean)
  const a = copyId ? copyOf(before, copyId) : undefined
  const b = copyId ? copyOf(after, copyId) : undefined
  const touched: string[] = []
  const touch = (x: string): void => void (x && !touched.includes(x) && touched.push(x))
  for (const o of ops) {
    if (o.op === 'add') touch(o.node.id)
    else if (o.op === 'update' || o.op === 'remove') touch(o.nodeId)
  }
  const cut = (t: string, max: number): string => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t)
  const steps: WorkflowRunSummary['steps'] = []
  for (const nid of touched) {
    const was = a?.nodes.find((n) => n.id === nid)
    const now = b?.nodes.find((n) => n.id === nid)
    if (!was && now) steps.push({ label: now.label, what: 'new step', fresh: true })
    else if (was && !now) steps.push({ label: was.label, what: 'removed', gone: true })
    if (!was || !now) continue
    const parts: string[] = []
    if (was.label !== now.label) parts.push(`was “${was.label}”`)
    if (was.kind !== now.kind) parts.push(kindName(now.kind).toLowerCase())
    if ((was.who ?? '') !== (now.who ?? '')) parts.push(now.who ? `who: ${now.who}` : 'who cleared')
    if ((was.tool ?? '') !== (now.tool ?? '')) parts.push(now.tool ? `tool: ${now.tool}` : 'tool cleared')
    if ((was.note ?? '') !== (now.note ?? '')) parts.push(now.note ? `note: ${cut(now.note, 70)}` : 'note cleared')
    const wm = was.measures
    const nm = now.measures
    const pair = (f: (x: number) => string, x?: number, y?: number): string => (y === undefined ? 'cleared' : x === undefined || x === y ? f(y) : `${f(x)} → ${f(y)}`)
    if (wm?.minutes !== nm?.minutes) parts.push(`⏱ ${pair(minutesLabel, wm?.minutes, nm?.minutes)}`)
    if (wm?.cost !== nm?.cost) parts.push(pair(costLabel, wm?.cost, nm?.cost))
    if (wm?.quality !== nm?.quality) parts.push(`★ ${pair(String, wm?.quality, nm?.quality)}`)
    if (wm?.repeats !== nm?.repeats) parts.push(`× ${pair(String, wm?.repeats, nm?.repeats)}`)
    const ideas = (now.ideas?.length ?? 0) - (was.ideas?.length ?? 0)
    if (ideas > 0) parts.push(`${ideas} idea${ideas === 1 ? '' : 's'}`)
    steps.push({ label: now.label, what: parts.join(' · ') || 'changed' })
  }
  // a change that only links or unlinks steps: say which
  if (!steps.length) {
    const name = (nid: string): string => b?.nodes.find((n) => n.id === nid)?.label ?? a?.nodes.find((n) => n.id === nid)?.label ?? nid
    for (const o of ops) {
      if (o.op === 'connect') steps.push({ label: `${name(o.edge.from)} → ${name(o.edge.to)}`, what: o.edge.loop ? 'linked back' : 'linked' })
      else if (o.op === 'disconnect' && o.before?.edge) steps.push({ label: `${name(o.before.edge.from)} → ${name(o.before.edge.to)}`, what: 'unlinked', gone: true })
    }
  }
  const ta = a ? totals(a) : undefined
  const tb = b ? totals(b) : undefined
  return {
    id,
    ...(b ? { copy: b.name } : {}),
    steps: steps.slice(0, RUN_STEPS_MAX),
    more: Math.max(0, steps.length - RUN_STEPS_MAX),
    ...(ta?.measured ? { before: { minutes: ta.minutes, cost: ta.cost } } : {}),
    ...(tb?.measured ? { after: { minutes: tb.minutes, cost: tb.cost } } : {})
  }
}

/** A mapper tool card's output: its summary, or (cards from before) just the workflow's id. */
export function readRunSummary(output?: string): WorkflowRunSummary | { id: string } {
  if (output?.startsWith('{')) {
    try {
      return JSON.parse(output) as WorkflowRunSummary
    } catch {
      /* an old card */
    }
  }
  return { id: output ?? '' }
}

// ---------------------------------------------------------------- what the mapper reads

function measureText(m?: WorkflowMeasures): string {
  if (!m) return ''
  // the mapper sees which numbers are the user's (it keeps them) and which came from the web
  const mark = (f: MeasureField): string => (fromOf(m, f) === 'estimate' ? '' : `(${fromOf(m, f)})`)
  const out: string[] = []
  if (m.minutes !== undefined) out.push(minutesLabel(m.minutes) + mark('minutes'))
  if (m.cost !== undefined) out.push(costLabel(m.cost) + mark('cost'))
  if (m.quality !== undefined) out.push(`q${m.quality}${mark('quality')}`)
  if (m.repeats && m.repeats > 1) out.push(`×${m.repeats}${mark('repeats')}`)
  return out.join(' ')
}

/** One step in a line, as the mapper reads it: id, name, kind, who, tool, measures, how many ideas. */
export function stepLine(n: WorkflowNode): string {
  return [`${n.id} ${n.label}`, n.kind !== 'step' ? n.kind : '', n.who ? `who: ${n.who}` : '', n.tool ? `tool: ${n.tool}` : '', n.roles?.length ? `roles: ${n.roles.join(', ')}` : '', measureText(n.measures), n.tips?.length ? `${n.tips.length} tip${n.tips.length > 1 ? 's' : ''}` : '', n.ideas?.length ? `${n.ideas.length} idea${n.ideas.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' | ')
}

/** One copy in a few lines: a line per step (id, name, kind, who, tool, measures), then the links. */
export function compactCopy(c: WorkflowCopy): string {
  const steps = c.nodes.map(stepLine)
  const links = c.edges.map((e) => `${e.from}→${e.to}${e.loop ? ' (back)' : ''}${e.label ? ` "${e.label}"` : ''}${e.tradeoff ? ` (gives up: ${e.tradeoff})` : ''}`)
  return `Copy "${c.name}" (${c.id})${c.about ? `: ${c.about}` : ''}\n${steps.join('\n') || '(no steps yet)'}${links.length ? `\nLinks: ${links.join(', ')}` : ''}`
}

/** The whole workflow as the mapper sees it when it joins (or when too much changed to list). */
export function compactWorkflow(wf: Workflow, copyId?: string): string {
  const open = copyOf(wf, copyId) ?? wf.copies[0]
  const others = wf.copies.filter((c) => c !== open)
  return [
    `[Workflow "${wf.title}" v${wf.version}${wf.goal ? `. Goal: ${wf.goal}` : ''}]`,
    open ? compactCopy(open) : '(no copies)',
    others.length ? `Other copies: ${others.map((c) => `"${c.name}" (${c.id}, ${c.nodes.length} steps)`).join(', ')}. Read one with read_steps.` : ''
  ]
    .filter(Boolean)
    .join('\n')
}

const name = (n?: Partial<WorkflowNode> | null): string => (n?.label ? `"${n.label}"` : '')

/** One change in a short sentence ("You renamed s4 "Scan" → "Photograph""), from the mapper's side. */
export function describeOp(op: WorkflowOp, wf?: Workflow): string {
  const who = op.by === 'user' ? 'The user' : 'You'
  const copyName = (id: string): string => (wf?.copies.find((c) => c.id === id)?.name ? `"${wf.copies.find((c) => c.id === id)!.name}"` : id)
  const where = wf && wf.copies.length > 1 && 'copyId' in op ? ` in ${copyName(op.copyId)}` : ''
  switch (op.op) {
    case 'restore':
      return `The user ${op.redo ? 'redid' : 'undid'} a change${op.label ? ` (${op.label})` : ''}: the diagram is as it was at v${op.to}`
    case 'goal':
      return `${who} set the goal${op.title ? ` (title "${op.title}")` : ''}${op.goal ? `: ${op.goal}` : ''}`
    case 'copy':
      return `${who} made the copy "${op.name}" (${op.copyId})${op.from ? ` from ${copyName(op.from)}` : ''}`
    case 'copyMeta':
      return `${who} changed the copy ${copyName(op.copyId)}${op.name ? `: named "${op.name}"` : ''}${op.tried ? `: tried numbers ${measureText(op.tried)}` : ''}${op.applied?.length ? `: ideas put in: ${op.applied.map((a) => a.name).join(', ')}` : ''}`
    case 'removeCopy':
      return `${who} removed the copy ${op.copyId}`
    case 'add':
      return `${who} added ${op.node.id} "${op.node.label}"${op.node.kind !== 'step' ? ` (${op.node.kind})` : ''}${where}`
    case 'remove':
      return `${who} removed ${op.nodeId} ${name(op.before)}${op.before?.edges?.length ? ' and its links' : ''}${where}`
    case 'connect':
      return `${who} linked ${op.edge.from}→${op.edge.to}${op.edge.loop ? ' (back)' : ''}${op.edge.label ? ` "${op.edge.label}"` : ''}${where}`
    case 'disconnect':
      return `${who} unlinked ${op.before?.edge ? `${op.before.edge.from}→${op.before.edge.to}` : op.edgeId}${where}`
    case 'edge':
      return `${who} changed the link ${op.before?.edge ? `${op.before.edge.from}→${op.before.edge.to}` : op.edgeId}${op.patch.label !== undefined ? ` label "${op.patch.label}"` : ''}${op.patch.loop !== undefined ? (op.patch.loop ? ' to a back-and-forth' : ' to a forward link') : ''}${where}`
    case 'move':
      return ''
    case 'update': {
      const parts: string[] = []
      const p = op.patch
      if (p.label !== undefined) parts.push(`renamed ${name(op.before)} → "${p.label}"`)
      if (p.kind !== undefined) parts.push(`made it ${p.kind}`)
      if (p.who !== undefined) parts.push(p.who ? `who: ${p.who}` : 'cleared who')
      if (p.tool !== undefined) parts.push(p.tool ? `tool: ${p.tool}` : 'cleared the tool')
      if (p.note !== undefined) parts.push(p.note ? `note: ${p.note.slice(0, 120)}` : 'cleared the note')
      if (p.measures !== undefined) parts.push(`measures ${measureText(p.measures ?? undefined) || 'cleared'}${p.measures?.qualityWhy ? ` (${p.measures.qualityWhy.slice(0, 80)})` : ''}`)
      if (p.ideas !== undefined) parts.push(`ideas now: ${(p.ideas ?? []).map((i) => i.name).join(', ') || 'none'}`)
      return `${who} changed ${op.nodeId}${p.label === undefined ? ` ${name(op.before)}` : ''}: ${parts.join('; ')}${where}`
    }
  }
}

/** At most this many pointed-at steps go with one message (the rest are left out). */
export const POINT_MAX = 30

/**
 * The steps the user pointed at in the diagram when sending (Point, or a box dragged around them): a line each, so
 * "this", "these" or "here" in their message is clear without the mapper reading anything else.
 */
export function pointNote(wf: Workflow, copyId: string, ids: string[]): string {
  const c = copyOf(wf, copyId) ?? wf.copies[0]
  if (!c) return ''
  // in the order given (the diagram's), each once
  const steps = [...new Set(ids)].slice(0, POINT_MAX).flatMap((id) => c.nodes.filter((n) => n.id === id))
  if (!steps.length) return ''
  const one = steps.length === 1
  return `[The user is pointing at ${one ? 'this step' : `these ${steps.length} steps`} in copy "${c.name}" (${c.id}): "this", "these" or "here" in their message mean${one ? 's it' : ' them'}]\n${steps.map(stepLine).join('\n')}`
}

/** Over this many changes, the mapper gets the diagram again in short instead of the list. */
export const NOTE_LIST_MAX = 40

/**
 * What the mapper is told with the next message: nothing when nothing changed since `seen`, the changes in short
 * sentences, or (first time, many changes, or changes older than the log keeps) the whole diagram in short.
 */
export function changeNote(wf: Workflow, seen: number, copyId?: string): string {
  // seen -1: the mapper has just joined; it gets the diagram as it is (even an empty one)
  if (seen < 0) return compactWorkflow(wf, copyId)
  if (seen >= wf.version) return ''
  const ops = wf.log.filter((o) => o.n > seen && o.op !== 'move')
  const lost = !wf.log.length || wf.log[0]!.n > seen + 1
  // an undo or redo puts back a whole state: the mapper gets the diagram as it is now, not a list
  if (lost || ops.length > NOTE_LIST_MAX || ops.some((o) => o.op === 'restore')) return compactWorkflow(wf, copyId)
  const lines = ops.map((o) => describeOp(o, wf)).filter(Boolean)
  if (!lines.length) return ''
  return `[Workflow "${wf.title}": changes since you last looked (v${seen}→v${wf.version})]\n${lines.map((l) => `- ${l}`).join('\n')}`
}

// ---------------------------------------------------------------- stages

/**
 * The user's next move, from the stage the workflow is at: what to do, why, the steps it is about (they pulse on the
 * diagram, each with a short tag) and how to get there. Null once every stage is done.
 */
export interface NextMove {
  stage: WorkflowStageKey
  title: string
  detail: string
  /** Step ids, the most important first, each with its tag ("to measure", "40% of the time"). */
  steps: { id: string; tag: string }[]
  /** Where Show me takes the user: a step's card (Details or Ideas), or the Compare view. */
  open: 'details' | 'ideas' | 'compare' | null
  /** How far along this stage is (measured steps), when that is countable. */
  progress?: { done: number; of: number }
}

export function nextMove(wf: Workflow, c: WorkflowCopy): NextMove | null {
  const now = workflowStages(wf, c).find((x) => x.state === 'now')?.key
  if (!now) return null
  const middle = c.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end')
  const s = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
  if (now === 'map') return { stage: now, title: 'Map the steps', detail: 'Tell the mapper how you do it now, or add steps yourself with a step’s +.', steps: [], open: null }
  if (now === 'measure') {
    const todo = middle.filter((n) => !measuredStep(n))
    return { stage: now, title: `Measure ${s(todo.length, 'step')}`, detail: 'Time, cost and quality for each: on its card, or ask the mapper to estimate them.', steps: todo.map((n) => ({ id: n.id, tag: 'to measure' })), open: 'details', progress: { done: middle.length - todo.length, of: middle.length } }
  }
  if (now === 'improve') {
    // the biggest time sinks (time × repeats), else the costliest: where ideas pay most
    const t = totals(c)
    const by = t.minutes > 0 ? 'minutes' : 'cost'
    const total = by === 'minutes' ? t.minutes : t.cost
    const weight = (n: WorkflowNode): number => ((by === 'minutes' ? n.measures?.minutes : n.measures?.cost) ?? 0) * Math.max(1, n.measures?.repeats ?? 1)
    const hot = middle
      .filter((n) => weight(n) > 0)
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, 2)
    const pct = (n: WorkflowNode): number => (total > 0 ? Math.round((weight(n) / total) * 100) : 0)
    const lead = hot[0]
    return {
      stage: now,
      title: hot.length ? `Find ideas for the biggest ${by === 'minutes' ? 'time sinks' : 'costs'}` : 'Find ideas to improve it',
      detail: lead ? `"${lead.label}" is ${pct(lead)}% of the ${by === 'minutes' ? 'time' : 'cost'} of one run. Ask for ideas on its card, or talk it through with the mapper.` : 'Ask the mapper what could make the whole thing faster, cheaper or better.',
      steps: hot.map((n) => ({ id: n.id, tag: `${pct(n)}% of the ${by === 'minutes' ? 'time' : 'cost'}` })),
      open: hot.length ? 'ideas' : null
    }
  }
  if (now === 'plan') {
    const tried = new Set(wf.copies.flatMap((x) => (x.applied ?? []).map((a) => a.idea)))
    const open = middle.filter((n) => (n.ideas ?? []).some((i) => !tried.has(i.id)))
    return { stage: now, title: 'Try an idea as a plan', detail: 'Open an idea and press Try it: a plan copy with it in, measured beside yours.', steps: open.map((n) => ({ id: n.id, tag: s((n.ideas ?? []).filter((i) => !tried.has(i.id)).length, 'idea') })), open: open.length ? 'ideas' : null }
  }
  return { stage: now, title: 'Compare your plans', detail: 'See them side by side with yours; once you try one for real, add its numbers there.', steps: [], open: 'compare' }
}

export type WorkflowStageKey = 'map' | 'measure' | 'improve' | 'plan' | 'compare'
export interface WorkflowStage {
  key: WorkflowStageKey
  label: string
  /** What the stage is, and what to ask for (a tooltip). */
  about: string
  state: 'done' | 'now' | 'next'
}

/** Where a workflow stands in the mapper's five stages, from what it holds (a stage is done once its work shows). */
/** A step with at least one of time, cost or quality. */
const measuredStep = (n: WorkflowNode): boolean => !!n.measures && (n.measures.minutes !== undefined || n.measures.cost !== undefined || !!n.measures.quality)

export function workflowStages(wf: Workflow, c: WorkflowCopy): WorkflowStage[] {
  const middle = c.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end')
  const measured = measuredStep
  const done: Record<WorkflowStageKey, boolean> = {
    map: middle.length >= 2,
    measure: middle.length > 0 && middle.every(measured),
    improve: wf.copies.some((x) => x.nodes.some((n) => (n.ideas ?? []).length > 0)),
    plan: wf.copies.length > 1,
    compare: wf.copies.some((x) => !!x.tried)
  }
  const list: Omit<WorkflowStage, 'state'>[] = [
    { key: 'map', label: 'Map', about: 'The steps as they are done now, manual ones too' },
    { key: 'measure', label: 'Measure', about: 'Time, cost, quality and repeats for each step' },
    { key: 'improve', label: 'Improve', about: 'Ideas that make steps faster, cheaper or better' },
    { key: 'plan', label: 'Plan', about: 'Copies of the workflow, each a plan to try' },
    { key: 'compare', label: 'Compare', about: 'The plans side by side, then the real numbers once one is tried' }
  ]
  const now = list.find((x) => !done[x.key])?.key
  return list.map((x) => ({ ...x, state: done[x.key] ? 'done' : x.key === now ? 'now' : 'next' }))
}

// ---------------------------------------------------------------- moving a step in the order

/** Where a dragged step can go: between two steps a forward link joins. home: where it already is (nothing changes). */
export interface StepSlot {
  from: string
  to: string
  home?: boolean
}

/** A step's forward links in and out (back-and-forth links stay as they are when it moves). */
function forwardOf(c: WorkflowCopy, id: string): { ins: WorkflowEdge[]; outs: WorkflowEdge[] } {
  const back = backEdges(c)
  const fwd = c.edges.filter((e) => !back.has(e.id))
  return { ins: fwd.filter((e) => e.to === id), outs: fwd.filter((e) => e.from === id) }
}

/** Taking the step out: its forward links go, and the steps before it link to the ones after it (the gap closes). */
function detachEdits(c: WorkflowCopy, id: string): WorkflowEdit[] {
  const { ins, outs } = forwardOf(c, id)
  const edits: WorkflowEdit[] = [...ins, ...outs].map((e) => ({ op: 'disconnect', copyId: c.id, edgeId: e.id }))
  for (const i of ins)
    for (const o of outs)
      if (i.from !== o.to && !c.edges.some((e) => e.from === i.from && e.to === o.to))
        edits.push({ op: 'connect', copyId: c.id, edge: { id: '', from: i.from, to: o.to, ...(i.label ? { label: i.label } : o.label ? { label: o.label } : {}) } })
  return edits
}

/** Edits played on a copy here (new links get stand-in ids), to show a change before it is made. */
function playLocal(c: WorkflowCopy, edits: WorkflowEdit[]): WorkflowCopy {
  let out: WorkflowCopy = { ...c, nodes: c.nodes.map((n) => ({ ...n })), edges: [...c.edges] }
  let k = 0
  for (const e of edits) {
    if (e.op === 'disconnect') out = { ...out, edges: out.edges.filter((x) => x.id !== e.edgeId) }
    else if (e.op === 'connect') out.edges.push({ ...e.edge, id: e.edge.id || `~${++k}` })
    else if (e.op === 'move') out.nodes = out.nodes.map((n) => (n.id === e.nodeId ? (({ pos: _p, ...rest }) => rest)(n) : n))
  }
  return out
}

// ---------------------------------------------------------------- an idea's knock-on effects, and trying it

const sign = (n: number, label: (v: number) => string): string => (n < 0 ? `−${label(-n)}` : `+${label(n)}`)
/** A step's numbers as an idea or its effect would change them: a short tag (−10m · −$2 · ★4). */
function deltaTag(m: WorkflowMeasures | undefined, e: { minutes?: number; cost?: number; quality?: number } | undefined): string {
  if (!e) return ''
  const out: string[] = []
  if (e.minutes !== undefined && e.minutes !== (m?.minutes ?? e.minutes)) out.push(sign(e.minutes - (m?.minutes ?? 0), minutesLabel))
  if (e.cost !== undefined && e.cost !== (m?.cost ?? e.cost)) out.push(sign(e.cost - (m?.cost ?? 0), costLabel))
  if (e.quality && e.quality !== m?.quality) out.push(`★${e.quality}`)
  return out.join(' · ')
}

/** The steps an idea changes (its own first, then those it affects), each with a short tag; gone: removed or merged. */
export function ideaAffects(c: WorkflowCopy, nodeId: string, idea: WorkflowIdea): { step: string; tag: string; gone: boolean }[] {
  const at = (id: string): WorkflowNode | undefined => c.nodes.find((n) => n.id === id)
  const own = at(nodeId)
  const out = [{ step: nodeId, tag: deltaTag(own?.measures, idea.effect) || 'changed', gone: false }]
  for (const a of idea.affects ?? []) {
    if (!at(a.step) || a.step === nodeId) continue
    out.push({ step: a.step, tag: a.change === 'remove' ? 'removed' : a.change === 'merge' ? 'merged in' : deltaTag(at(a.step)?.measures, a.effect) || 'changed', gone: a.change !== 'numbers' })
  }
  return out
}

/** What an idea saves (negative) or adds over one whole run, repeats counted: its own step and the steps it affects. */
export function ideaNet(c: WorkflowCopy, nodeId: string, idea: WorkflowIdea): { minutes: number; cost: number } {
  const at = (id: string): WorkflowNode | undefined => c.nodes.find((n) => n.id === id)
  const times = (n?: WorkflowNode): number => Math.max(1, n?.measures?.repeats ?? 1)
  const delta = (n: WorkflowNode | undefined, e?: { minutes?: number; cost?: number }): { minutes: number; cost: number } => ({
    minutes: e?.minutes !== undefined ? (e.minutes - (n?.measures?.minutes ?? 0)) * times(n) : 0,
    cost: e?.cost !== undefined ? (e.cost - (n?.measures?.cost ?? 0)) * times(n) : 0
  })
  const total = delta(at(nodeId), idea.effect)
  for (const a of idea.affects ?? []) {
    const n = at(a.step)
    if (!n || a.step === nodeId) continue
    const d = a.change === 'numbers' ? delta(n, a.effect) : { minutes: -(n.measures?.minutes ?? 0) * times(n), cost: -(n.measures?.cost ?? 0) * times(n) }
    total.minutes += d.minutes
    total.cost += d.cost
  }
  return total
}

/**
 * The edits that put an idea into a copy (copyId: that copy, a clone of c or c itself): its step takes the idea's
 * numbers and loses the idea (it is done now); steps it makes unnecessary or merges are taken out and the flow closes
 * up around them; steps it changes take their new numbers. The copy remembers the idea and the steps it changed.
 */
export function applyIdeaEdits(c: WorkflowCopy, nodeId: string, idea: WorkflowIdea, copyId: string): WorkflowEdit[] {
  const edits: WorkflowEdit[] = []
  let work: WorkflowCopy = { ...c, id: copyId }
  const push = (e: WorkflowEdit[]): void => {
    edits.push(...e)
    work = playLocal(work, e)
  }
  const numbers = (n: WorkflowNode, e?: { minutes?: number; cost?: number; quality?: number }): WorkflowMeasures => {
    const m: WorkflowMeasures = { ...n.measures, from: { ...(n.measures?.from ?? {}) } }
    for (const f of ['minutes', 'cost', 'quality'] as const) {
      const v = e?.[f]
      if (v === undefined) continue
      m[f] = v
      m.from![f] = 'estimate'
    }
    return m
  }
  const own = c.nodes.find((n) => n.id === nodeId)
  if (!own) return []
  edits.push({ op: 'update', copyId, nodeId, patch: { measures: numbers(own, idea.effect), ideas: (own.ideas ?? []).filter((i) => i.id !== idea.id) } })
  for (const a of idea.affects ?? []) {
    const n = work.nodes.find((x) => x.id === a.step)
    if (!n || a.step === nodeId) continue
    if (a.change === 'numbers') edits.push({ op: 'update', copyId, nodeId: n.id, patch: { measures: numbers(n, a.effect) } })
    else {
      push(detachEdits(work, n.id).map((e) => ({ ...e, copyId })))
      edits.push({ op: 'remove', copyId, nodeId: n.id })
      work = { ...work, nodes: work.nodes.filter((x) => x.id !== n.id), edges: work.edges.filter((x) => x.from !== n.id && x.to !== n.id) }
    }
  }
  const steps = ideaAffects(c, nodeId, idea).map((x) => x.step)
  edits.push({ op: 'copyMeta', copyId, applied: [...(c.applied ?? []), { idea: idea.id, name: idea.name, steps }] })
  return edits
}

/** The copy without the step (the gap it leaves closed), and the places it could go: one per forward link. */
export function stepSlots(c: WorkflowCopy, id: string): { without: WorkflowCopy; slots: StepSlot[] } {
  // where it starts and where it ends stay first and last: they have no other place to go
  const kind = c.nodes.find((n) => n.id === id)?.kind
  if (kind === 'start' || kind === 'end') return { without: c, slots: [] }
  const { ins, outs } = forwardOf(c, id)
  const played = playLocal(c, detachEdits(c, id))
  const without = { ...played, nodes: played.nodes.filter((n) => n.id !== id), edges: played.edges.filter((e) => e.from !== id && e.to !== id) }
  const back = backEdges(without)
  const slots = without.edges.filter((e) => !back.has(e.id)).map((e) => ({ from: e.from, to: e.to, ...(ins.some((i) => i.from === e.from) && outs.some((o) => o.to === e.to) ? { home: true } : {}) }))
  return { without, slots }
}

/** The edits that move a step into a slot, as one change (null: it is already there). A moved step is no longer pinned. */
export function moveStepEdits(c: WorkflowCopy, id: string, slot: StepSlot): WorkflowEdit[] | null {
  if (slot.home) return null
  const detached = detachEdits(c, id)
  const gapNow = playLocal(c, detached).edges.find((e) => e.from === slot.from && e.to === slot.to)
  if (!gapNow) return null
  const edits: WorkflowEdit[] = [...detached]
  // the link it goes into: an existing one is taken out; one the detaching just made is simply not made
  const madeNow = detached.findIndex((e) => e.op === 'connect' && e.edge.from === slot.from && e.edge.to === slot.to)
  if (madeNow >= 0) edits.splice(madeNow, 1)
  else edits.push({ op: 'disconnect', copyId: c.id, edgeId: gapNow.id })
  edits.push({ op: 'connect', copyId: c.id, edge: { id: '', from: slot.from, to: id, ...(gapNow.label ? { label: gapNow.label } : {}) } })
  edits.push({ op: 'connect', copyId: c.id, edge: { id: '', from: id, to: slot.to } })
  if (c.nodes.find((n) => n.id === id)?.pos) edits.push({ op: 'move', copyId: c.id, nodeId: id, pos: null })
  return edits
}

/** The copy as it will be once the step is in that slot (to show it while the step is dragged there). */
export function previewMove(c: WorkflowCopy, id: string, slot: StepSlot): WorkflowCopy {
  const edits = moveStepEdits(c, id, slot)
  return edits ? playLocal(c, edits) : c
}

// ---------------------------------------------------------------- layout

export const NODE_W = 224
export const NODE_H = 92
/** Between steps side by side (branches), and between one step and the next (top to bottom). */
const GAP_X = 34
const GAP_Y = 54

export interface Placed {
  x: number
  y: number
  rank: number
}

/** Which links go back to an earlier step (marked so, or closing a cycle). */
export function backEdges(c: WorkflowCopy): Set<string> {
  const back = new Set(c.edges.filter((e) => e.loop).map((e) => e.id))
  const out = new Map<string, WorkflowEdge[]>()
  for (const e of c.edges) if (!back.has(e.id)) out.set(e.from, [...(out.get(e.from) ?? []), e])
  const state = new Map<string, 1 | 2>()
  const visit = (id: string): void => {
    state.set(id, 1)
    for (const e of out.get(id) ?? []) {
      const s = state.get(e.to)
      if (s === 1) back.add(e.id)
      else if (!s) visit(e.to)
    }
    state.set(id, 2)
  }
  const incoming = new Set(c.edges.filter((e) => !back.has(e.id)).map((e) => e.to))
  for (const n of c.nodes) if (!incoming.has(n.id) && !state.get(n.id)) visit(n.id)
  for (const n of c.nodes) if (!state.get(n.id)) visit(n.id)
  return back
}

/**
 * Top-to-bottom layers (a panel beside the chat is taller than it is wide): each step one row below the latest step
 * before it; steps in a row ordered by where the steps before them sit (so branches do not cross), centred on the
 * middle line. A step you dragged stays put.
 */
export function layoutCopy(c: WorkflowCopy): Map<string, Placed> {
  const back = backEdges(c)
  const fwd = c.edges.filter((e) => !back.has(e.id))
  const preds = new Map<string, string[]>()
  for (const e of fwd) preds.set(e.to, [...(preds.get(e.to) ?? []), e.from])
  const rank = new Map<string, number>()
  const rankOf = (id: string, guard = 0): number => {
    const r = rank.get(id)
    if (r !== undefined) return r
    if (guard > c.nodes.length) return 0
    const ps = preds.get(id) ?? []
    const v = ps.length ? Math.max(...ps.map((p) => rankOf(p, guard + 1))) + 1 : 0
    rank.set(id, v)
    return v
  }
  for (const n of c.nodes) rankOf(n.id)
  const cols = new Map<number, string[]>()
  for (const n of c.nodes) cols.set(rank.get(n.id)!, [...(cols.get(rank.get(n.id)!) ?? []), n.id])
  const order = new Map<string, number>()
  const ranks = [...cols.keys()].sort((a, b) => a - b)
  for (const r of ranks) {
    const ids = cols.get(r)!
    const bary = (id: string): number => {
      const ps = (preds.get(id) ?? []).map((p) => order.get(p)).filter((x): x is number => x !== undefined)
      return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : ids.indexOf(id)
    }
    const sorted = [...ids].sort((a, b) => bary(a) - bary(b) || ids.indexOf(a) - ids.indexOf(b))
    sorted.forEach((id, i) => order.set(id, i - (sorted.length - 1) / 2))
  }
  const placed = new Map<string, Placed>()
  for (const n of c.nodes) {
    const r = rank.get(n.id) ?? 0
    placed.set(n.id, n.pos ? { x: n.pos.x, y: n.pos.y, rank: r } : { x: (order.get(n.id) ?? 0) * (NODE_W + GAP_X), y: r * (NODE_H + GAP_Y), rank: r })
  }
  return placed
}

/**
 * The line between two steps: bottom middle to top middle, with its arrowhead; or, back to an earlier step (a
 * back-and-forth), an arc out to the right side.
 */
export function edgePath(a: Placed, b: Placed, back: boolean): { d: string; mid: { x: number; y: number }; tip: string } {
  if (back || b.y <= a.y) {
    const x1 = a.x + NODE_W
    const y1 = a.y + NODE_H / 2
    const x2 = b.x + NODE_W
    const y2 = b.y + NODE_H / 2
    const side = Math.max(x1, x2) + 36 + Math.min(60, Math.abs(y1 - y2) * 0.12)
    return { d: `M ${x1} ${y1} C ${side} ${y1}, ${side} ${y2}, ${x2} ${y2}`, mid: { x: side - 4, y: (y1 + y2) / 2 }, tip: `${x2 + 9},${y2 - 5} ${x2 + 9},${y2 + 5} ${x2},${y2}` }
  }
  const x1 = a.x + NODE_W / 2
  const y1 = a.y + NODE_H
  const x2 = b.x + NODE_W / 2
  const y2 = b.y
  const dy = Math.max(24, (y2 - y1) / 2)
  return { d: `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`, mid: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }, tip: `${x2 - 5},${y2 - 9} ${x2 + 5},${y2 - 9} ${x2},${y2}` }
}

// ---------------------------------------------------------------- files

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const csvCell = (s: string | number | undefined): string => {
  const t = s === undefined ? '' : String(s)
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}
export const kindName = (k: WorkflowNodeKind): string => NODE_KINDS.find((x) => x.kind === k)?.label ?? 'Step'

/** Steps in the order they happen (by row, then left to right). */
export function stepsInOrder(c: WorkflowCopy): WorkflowNode[] {
  const at = layoutCopy(c)
  return [...c.nodes].sort((a, b) => (at.get(a.id)!.rank - at.get(b.id)!.rank) || (at.get(a.id)!.x - at.get(b.id)!.x))
}

/** Where a step's numbers came from, in words (for the downloads). */
function originsText(m: WorkflowMeasures): string {
  return MEASURE_FIELDS.filter((f) => m[f] !== undefined)
    .map((f) => {
      const from = fromOf(m, f)
      const src = from === 'web' ? m.sources?.find((s) => s.field === f) : undefined
      return `${FIELD_NAME[f]}: ${from}${src ? ` (${src.url})` : ''}`
    })
    .join('; ')
}

export function toCsv(c: WorkflowCopy): string {
  const head = ['Step', 'Name', 'Kind', 'Who', 'Tool', 'Minutes', 'Cost', 'Quality (1-5)', 'Quality why', 'Repeats', 'Total minutes', 'Total cost', 'Numbers from', 'Ideas', 'Note']
  const rows = stepsInOrder(c).map((n) => {
    const m = n.measures ?? {}
    const times = Math.max(1, m.repeats ?? 1)
    return [n.id, n.label, kindName(n.kind), n.who, n.tool, m.minutes, m.cost, m.quality, m.qualityWhy, m.repeats, m.minutes !== undefined ? m.minutes * times : undefined, m.cost !== undefined ? m.cost * times : undefined, originsText(m), (n.ideas ?? []).map((i) => `${i.name}: ${i.why}`).join('; '), n.note].map(csvCell).join(',')
  })
  return `${[head.join(','), ...rows].join('\r\n')}\r\n`
}

export function toMarkdown(wf: Workflow, c: WorkflowCopy): string {
  const t = totals(c)
  const rows = stepsInOrder(c).map((n) => {
    const m = n.measures ?? {}
    return `| ${n.id} | ${n.label.replace(/\|/g, '/')} | ${kindName(n.kind)} | ${n.who ?? ''} | ${n.tool ?? ''} | ${m.minutes !== undefined ? minutesLabel(m.minutes) : ''} | ${m.cost !== undefined ? costLabel(m.cost) : ''} | ${m.quality ?? ''} | ${m.repeats ?? ''} |`
  })
  const ideas = c.nodes.flatMap((n) => (n.ideas ?? []).map((i) => `- **${n.label}**: ${i.name} (${IDEA_KINDS[i.kind]}): ${i.why}${i.link ? ` (${i.link})` : ''}`))
  const o = measureOrigins(c)
  const sources = c.nodes.flatMap((n) => (n.measures?.sources ?? []).map((s) => `- **${n.label}** (${FIELD_NAME[s.field]}): [${s.title}](${s.url})`))
  return [
    `# ${wf.title}`,
    wf.goal ? `\n${wf.goal}` : '',
    `\n## ${c.name}${c.about ? `\n\n${c.about}` : ''}`,
    `\n| Step | Name | Kind | Who | Tool | Time | Cost | Quality | Repeats |\n|---|---|---|---|---|---|---|---|---|\n${rows.join('\n')}`,
    `\n**Total:** ${t.steps} steps · ${minutesLabel(t.minutes)} · ${costLabel(t.cost)}${t.quality ? ` · quality ${t.quality} (weakest ${t.weakest})` : ''}`,
    o.estimate + o.web + o.yours ? `\nNumbers: ${o.yours} yours, ${o.web} from the web, ${o.estimate} estimates.` : '',
    sources.length ? `\n## Sources\n\n${sources.join('\n')}` : '',
    ideas.length ? `\n## Ideas\n\n${ideas.join('\n')}` : '',
    c.edges.length ? `\n## Links\n\n${c.edges.map((e) => `- ${e.from} → ${e.to}${e.loop ? ' (back-and-forth)' : ''}${e.label ? `: ${e.label}` : ''}`).join('\n')}` : ''
  ]
    .filter(Boolean)
    .join('\n')
}

export function toMermaid(c: WorkflowCopy): string {
  const id = (s: string): string => s.replace(/[^A-Za-z0-9_]/g, '_')
  const label = (s: string): string => s.replace(/"/g, "'")
  const shape = (n: WorkflowNode): string => {
    const l = label(n.label)
    if (n.kind === 'start' || n.kind === 'end') return `${id(n.id)}(["${l}"])`
    if (n.kind === 'decision') return `${id(n.id)}{"${l}"}`
    if (n.kind === 'manual') return `${id(n.id)}[/"${l}"/]`
    if (n.kind === 'wait') return `${id(n.id)}(("${l}"))`
    return `${id(n.id)}["${l}"]`
  }
  const back = backEdges(c)
  return [
    'flowchart TD',
    ...c.nodes.map((n) => `  ${shape(n)}`),
    ...c.edges.map((e) => `  ${id(e.from)} ${back.has(e.id) ? '-.->' : '-->'}${e.label ? `|"${label(e.label)}"|` : ''} ${id(e.to)}`)
  ].join('\n')
}

/** A draw.io (diagrams.net) file, with the steps where they are drawn. */
export function toDrawio(wf: Workflow, c: WorkflowCopy): string {
  const at = layoutCopy(c)
  const style = (n: WorkflowNode): string =>
    n.kind === 'decision'
      ? 'rhombus;whiteSpace=wrap;html=1;fillColor=#fff4e6;strokeColor=#e8590c;'
      : n.kind === 'start' || n.kind === 'end'
        ? 'rounded=1;arcSize=50;whiteSpace=wrap;html=1;fillColor=#ebfbee;strokeColor=#2f9e44;'
        : n.kind === 'manual'
          ? 'shape=document;whiteSpace=wrap;html=1;fillColor=#fff9db;strokeColor=#f08c00;'
          : 'rounded=1;whiteSpace=wrap;html=1;fillColor=#ffffff;strokeColor=#868e96;'
  const back = backEdges(c)
  const cells = [
    ...c.nodes.map((n) => {
      const p = at.get(n.id)!
      const m = measureText(n.measures)
      return `<mxCell id="${esc(n.id)}" value="${esc(n.label + (m ? `\n${m}` : ''))}" style="${style(n)}" vertex="1" parent="1"><mxGeometry x="${Math.round(p.x)}" y="${Math.round(p.y + 400)}" width="${NODE_W}" height="${NODE_H}" as="geometry"/></mxCell>`
    }),
    ...c.edges.map((e) => `<mxCell id="${esc(e.id)}" value="${esc(e.label ?? '')}" style="edgeStyle=orthogonalEdgeStyle;curved=1;html=1;${back.has(e.id) ? 'dashed=1;' : ''}" edge="1" parent="1" source="${esc(e.from)}" target="${esc(e.to)}"><mxGeometry relative="1" as="geometry"/></mxCell>`)
  ]
  return `<mxfile host="Plotter"><diagram name="${esc(`${wf.title} - ${c.name}`)}"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram></mxfile>`
}

/** A workflow from a .plotter-workflow.json file, checked enough to open (new id; no chat). */
export function parseWorkflowFile(text: string): Omit<Workflow, 'id' | 'createdAt' | 'updatedAt'> {
  const j = JSON.parse(text) as Partial<Workflow> & { plotterWorkflow?: number }
  if (!Array.isArray(j.copies) || !j.copies.length) throw new Error('That is not a Plotter workflow file.')
  const copies: WorkflowCopy[] = j.copies.map((c, i) => ({
    id: String(c.id ?? `c${i + 1}`),
    name: String(c.name ?? `Copy ${i + 1}`),
    ...(c.from ? { from: String(c.from) } : {}),
    ...(c.about ? { about: String(c.about) } : {}),
    nodes: (Array.isArray(c.nodes) ? c.nodes : []).filter((n) => n && n.id).map((n) => ({ ...n, id: String(n.id), label: String(n.label ?? 'Step'), kind: NODE_KINDS.some((k) => k.kind === n.kind) ? n.kind : 'step' })),
    edges: (Array.isArray(c.edges) ? c.edges : []).filter((e) => e && e.from && e.to).map((e, k) => ({ ...e, id: String(e.id ?? `e${k + 1}`), from: String(e.from), to: String(e.to) })),
    ...(c.tried ? { tried: c.tried } : {})
  }))
  return { title: String(j.title ?? 'Workflow'), goal: String(j.goal ?? ''), copies, log: [], version: 0, seq: Math.max(Number(j.seq) || 0, 1000) }
}

/** The mapper a reply offered, from its guest-offer block. */
export function guestOfferIn(text: string): { guest: 'workflow'; why: string } | null {
  const m = /```[ \t]*guest-offer[ \t]*\n([\s\S]*?)(```|$)/i.exec(text)
  if (!m) return null
  try {
    const j = JSON.parse(m[1]!.trim()) as Record<string, unknown>
    return j['guest'] === 'workflow' ? { guest: 'workflow', why: String(j['why'] ?? '').trim().slice(0, 200) } : null
  } catch {
    return null
  }
}

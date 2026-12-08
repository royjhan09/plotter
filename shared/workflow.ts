/**
 * Workflows: how something gets made, step by step, as a diagram (the Workflow mapper draws it in a chat; you can
 * edit it by hand). Every change, the mapper's or yours, is one numbered op in the workflow's log, so the mapper is
 * told only what changed since it last looked, never the whole diagram again. Shared by the main process (the store,
 * the mapper's tools) and the window (the panel, which plays the ops as they arrive).
 */
import { GUIDELINES } from './kindFields'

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
/** The coding AI in the chat (Claude Code) as the one who works a step: a step of a build plan. */
export const CODER = 'claude-code'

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
  /** What shows it is done: a result that can be checked ("Post drafted, under 100 words"), not an activity. */
  doneWhen?: string
  /** What counts as proof that it worked (unset: from its kind, see proofKindOf). */
  proof?: ProofKind
  /** This step's own checking rule, over the one set for its type of proof (a main asset: your word after). */
  rule?: Partial<ProofRule>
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
  /** Tried and crossed out: hidden from you (until you ask), always known to Plotter, which never suggests it again. */
  crossed?: Crossed
}

/** Why a way was crossed out, and what would make it worth trying again (none: it is wrong in itself). */
export interface Crossed {
  why: string
  unless?: string
  at: number
  runId?: string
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
  | { op: 'edge'; copyId: string; edgeId: string; patch: { label?: string; loop?: boolean; tradeoff?: string; crossed?: Crossed | null } }
  | { op: 'move'; copyId: string; nodeId: string; pos: { x: number; y: number } | null }
  | { op: 'copy'; copyId: string; from?: string; name: string; about?: string }
  | { op: 'copyMeta'; copyId: string; name?: string; about?: string; tried?: WorkflowMeasures; applied?: WorkflowCopy['applied'] }
  | { op: 'removeCopy'; copyId: string }
  | { op: 'goal'; title?: string; goal?: string; area?: string }
  /** Undo or redo: the whole workflow went back (or forward) to how it was at version `to` (only Plotter makes it). */
  | { op: 'restore'; to: number; redo?: boolean; label?: string }

/** A change as kept in the log: numbered, who made it, and what it replaced (to say what changed). */
export type WorkflowOp = WorkflowEdit & { n: number; at: number; by: 'role' | 'user'; before?: Partial<WorkflowNode> & { edge?: WorkflowEdge; edges?: WorkflowEdge[] } }

export interface Workflow {
  id: string
  title: string
  goal: string
  /** The type of work it is a tree for ("Mobile game"): the Market groups by it, and the mapper reuses one in use. */
  area?: string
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
  /** The routes taken through its forks, from real runs (capped at ROUTE_CAP, the least used dropped): beside the map, never in its log. */
  routes?: Route[]
}

/** A route as a list shows it (Follow's menu). */
export type RouteSummary = Pick<Route, 'id' | 'copyId' | 'name' | 'followed'>

/** A route through the tree: the way taken at each fork, learned from runs that went that way. */
export interface Route {
  id: string
  copyId: string
  /** Fork (decision) id → the way taken there. */
  picks: Record<string, string>
  /** From its picks ("3D · bought art"). */
  name: string
  /** Runs that went this way, and how many of them reached the end. */
  followed: number
  finished: number
  lastAt: number
}

export const ROUTE_CAP = 12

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
  area?: string
  chatId?: string
  chatTitle?: string
  projectId?: string
  companyId?: string
  copies: { id: string; name: string; totals: WorkflowTotals }[]
  /** The routes you can follow (none through a crossed-out way), the most followed first. */
  routes: RouteSummary[]
  updatedAt: number
}

/** The ops kept in a workflow's log. */
export const LOG_CAP = 400

// ---------------------------------------------------------------- following a workflow while doing the work

/**
 * What counts as proof that a step worked. Proof is only what Plotter recorded in the chat (a run's output, a
 * picture, a file, your words), never a role saying it did something.
 */
export type ProofKind = 'decision' | 'text' | 'picture' | 'motion' | 'tests' | 'file' | 'play' | 'user'

export const PROOF_KINDS: { kind: ProofKind; label: string; short: string; means: string }[] = [
  { kind: 'decision', label: 'Your decision', short: 'Your pick', means: 'your pick between the ways on' },
  { kind: 'text', label: 'Writing', short: 'The text itself', means: 'the text itself, shown in the chat' },
  { kind: 'picture', label: 'Picture', short: 'The picture, seen', means: 'the picture itself (made or attached in the chat), seen, not described' },
  { kind: 'motion', label: 'Motion', short: 'Animation, interaction', means: 'the animation, video or interaction itself; frames cannot show how it feels' },
  { kind: 'tests', label: 'Tests', short: 'A real test run', means: 'a real run of the tests or command, with its output and whether it passed' },
  { kind: 'file', label: 'File or link', short: 'The file or link', means: 'the file or link itself, made or attached in the chat' },
  { kind: 'play', label: 'Played', short: 'Played as a player', means: 'the built thing played or used by you yourself, as a player would: what they see and feel, never how it was made' },
  { kind: 'user', label: 'Your check', short: 'Only you can judge', means: 'your own word: only you can judge it' }
]

/** The types of proof whose rule you can set (a decision and your own check are always yours alone). */
export const RULED_PROOFS = PROOF_KINDS.filter((k) => k.kind !== 'decision' && k.kind !== 'user')

export const SIGN_OFF_LABEL: Record<ProofRule['signOff'], string> = { none: 'No', after: 'After the Overseer', only: 'Only you' }
export const STRICT_LABEL: Record<ProofRule['strict'], string> = { light: 'Light', normal: 'Normal', strict: 'Strict' }

/**
 * How a type of proof is checked. signOff: none (the Overseer's pass is enough), after (the Overseer, then you), only
 * (you alone, no Overseer call). tries: how many times AI roles rework a not yet on their own before you are told.
 */
export interface ProofRule {
  signOff: 'none' | 'after' | 'only'
  tries: number
  strict: 'light' | 'normal' | 'strict'
}

export const PROOF_DEFAULTS: Record<ProofKind, ProofRule> = {
  decision: { signOff: 'only', tries: 0, strict: 'normal' },
  text: { signOff: 'none', tries: 2, strict: 'normal' },
  picture: { signOff: 'none', tries: 2, strict: 'normal' },
  motion: { signOff: 'after', tries: 2, strict: 'strict' },
  tests: { signOff: 'none', tries: 3, strict: 'strict' },
  file: { signOff: 'none', tries: 2, strict: 'normal' },
  play: { signOff: 'after', tries: 3, strict: 'normal' },
  user: { signOff: 'only', tries: 0, strict: 'normal' }
}

/** Your rules per type of proof (Settings), over the defaults. */
export type ProofRules = Partial<Record<ProofKind, Partial<ProofRule>>>

type Checked = { kind?: WorkflowNodeKind; roles?: string[]; proof?: ProofKind; rule?: Partial<ProofRule> }

/** A step's type of proof: its own, else from its kind (a decision: yours; by hand: your check; else writing). */
export const proofKindOf = (n: Checked): ProofKind =>
  n.proof ?? (n.kind === 'decision' ? 'decision' : n.kind === 'manual' || (n.roles?.length && n.roles.every((r) => r === YOU)) ? 'user' : 'text')

/** The rule a step is checked by: the default for its type of proof, your rules over it, the step's own over those. */
export function ruleFor(n: Checked, rules?: ProofRules): ProofRule {
  const kind = proofKindOf(n)
  const r = { ...PROOF_DEFAULTS[kind], ...(rules?.[kind] ?? {}), ...(n.rule ?? {}) }
  return { signOff: r.signOff, tries: Math.max(0, Math.min(9, Math.round(r.tries))), strict: r.strict }
}

/** AI roles (or Plotter) work it, so a not yet can be reworked without you. */
export const aiWorked = (n: Checked): boolean => !n.roles?.length || n.roles.some((r) => r !== YOU)

/** The step or fix step the run is on, as something with a rule. */
/** Whether the step being checked is a coding AI's (its lead is Claude Code): then the Overseer plays what it built. */
export const coderChecked = (run: FollowRun, c: WorkflowCopy): boolean => (placeChecked(run, c)?.roles ?? []).find((r) => r !== YOU) === CODER

export function placeChecked(run: FollowRun, c: WorkflowCopy): Checked | undefined {
  const { node, detour } = runPlace(run, c)
  return node ?? (detour ? { roles: detour.roles } : undefined)
}

/** The Overseer's verdict on a step: done, not yet (what is missing), or done but the plan should change. */
export type Verdict = 'done' | 'not_yet' | 'change'

export interface StepCheck {
  verdict: Verdict
  why: string
  missing?: string[]
  /** What to sort out before the next step. */
  beforeNext?: string[]
  /** Your own word, not the Overseer's. */
  by?: 'you'
  /** Asked how it is going mid-step (Check): a not yet then is no try, and nothing is sent back to rework. */
  progress?: boolean
  /** The one doing the step said it cannot finish it (a run that fails, something it cannot get): a try, like a not yet. */
  blocked?: boolean
  /** Blocked on something only the user can do: it waits for them at once. */
  onYou?: boolean
  /** What the Overseer saw playing it: small pictures to show with the verdict (kept on a step's latest check only). */
  seen?: string[]
  /** The same pictures full size, as files the coding AI opens when it is sent back. */
  shots?: string[]
  at: number
}

/** One step as it went while following. */
export interface FollowStep {
  state: 'doing' | 'done' | 'skipped'
  startedAt?: number
  doneAt?: number
  /** The way taken out of it. */
  way?: string
  /** Notes written while doing it (by you or the role that answered). */
  notes?: { text: string; at: number; by: string }[]
  /** The Overseer's checks of it, oldest first. */
  checks?: StepCheck[]
  /** Times AI roles were sent back to rework it after a not yet. */
  tries?: number
  /** Waiting on you: your word after the Overseer passed it, or stuck (still not right past its tries). */
  wait?: 'you' | 'stuck'
}

/** A fix step for this run only (the map is not changed): once judged done, the run goes back to the step it came from. */
export interface Detour {
  id: string
  label: string
  roles?: string[]
  doneWhen?: string
  from: string
}

/** A change to the workflow itself the Overseer suggests from what really happened: never made without the user. */
export interface MapOffer {
  id: string
  text: string
  kind: 'tip' | 'step' | 'way' | 'skip'
  nodeId?: string
  state: 'open' | 'taken' | 'dropped'
}

/** Following one copy of a workflow in a chat: where you are, how each step went, what was done off the map. */
export interface FollowRun {
  id: string
  copyId: string
  chatId?: string
  startedAt: number
  endedAt?: number
  /** The step (or detour) you are on (null: finished or not started). */
  at: string | null
  /** Steps and detours by id. */
  steps: Record<string, FollowStep>
  offMap: { text: string; at: number; after?: string }[]
  detours?: Detour[]
  offers?: MapOffer[]
  /** A role finished the work of what the run is on and asked the Overseer to check it (cleared by a check or a move). */
  ask?: { at: number; by: string; text?: string }
  /** The route picked when it started: its way at each fork is taken unless another is picked. */
  route?: { id: string; name: string; picks: Record<string, string> }
}

/** The Overseer's judgement as its tool gives it. */
export interface Judgement {
  verdict: Verdict
  why: string
  missing?: string[]
  beforeNext?: string[]
  /** At a decision (or to reroute): the way to go on by. */
  way?: string
  /** Reroute: skip ahead to this step. */
  to?: string
  /** A fix step for this run only. */
  detour?: { label: string; roles?: string[]; doneWhen?: string }
  /** Asked how it is going, not claimed done. */
  progress?: boolean
  /** The one doing it cannot finish it (step_blocked), not the Overseer's verdict. */
  blocked?: boolean
  /** Blocked on something only the user can do (an install, a key, an account): it waits for them at once, never sent back. */
  onYou?: boolean
  /** What the Overseer saw playing it (small pictures) and the same pictures as files. */
  seen?: string[]
  shots?: string[]
}

/** A change to a run, from the Next step card, the diagram or the reply's follow tools. */
export type FollowChange =
  | { kind: 'start'; copyId: string; chatId?: string; routeId?: string }
  | { kind: 'move'; runId: string; state?: 'done' | 'skipped'; way?: string; to?: string }
  | { kind: 'note'; runId: string; text: string; by: string; nodeId?: string }
  | { kind: 'off'; runId: string; text: string }
  | { kind: 'judge'; runId: string; judgement: Judgement }
  | { kind: 'ask'; runId: string; by: string; text?: string }
  | { kind: 'yourWord'; runId: string; ok: boolean; why?: string }
  /** The step waits for your word with no check (nothing the Overseer could use shows it), why noted on the step. */
  | { kind: 'waitYou'; runId: string; why: string }
  | { kind: 'retry'; runId: string }
  | { kind: 'offer'; runId: string; text: string; offer: MapOffer['kind']; nodeId?: string }
  | { kind: 'offerState'; runId: string; offerId: string; state: 'taken' | 'dropped' }
  /** Cross out the way a step was done (the one the run is on, unless nodeId), with why and when to try it again. */
  | { kind: 'cross'; runId: string; nodeId?: string; why: string; unless?: string }
  | { kind: 'end'; runId: string }

export const RUN_CAP = 20
const NOTES_PER_STEP = 30
const OFF_MAP_CAP = 60
const CHECKS_PER_STEP = 12
const DETOUR_CAP = 20
const OFFER_CAP = 30

/** The ways out of a step, with where each goes. */
export function waysOut(c: WorkflowCopy, nodeId: string): { edge: WorkflowEdge; to: WorkflowNode }[] {
  return c.edges.filter((e) => e.from === nodeId).flatMap((edge) => {
    const to = c.nodes.find((n) => n.id === edge.to)
    return to ? [{ edge, to }] : []
  })
}

// ---------------------------------------------------------------- a tree: forks and the ways crossed out of them

/** Steps reached from these, forward only (never along a way back), not through the ways left out. */
function reach(c: WorkflowCopy, from: string[], skip: (e: WorkflowEdge) => boolean): Set<string> {
  const seen = new Set(from)
  const todo = [...from]
  while (todo.length) {
    const id = todo.pop()!
    for (const e of c.edges) if (e.from === id && !e.loop && !skip(e) && !seen.has(e.to)) (seen.add(e.to), todo.push(e.to))
  }
  return seen
}
/** Where the tree begins: Start, and any step no way leads into. */
function roots(c: WorkflowCopy): string[] {
  const into = new Set(c.edges.filter((e) => !e.loop).map((e) => e.to))
  return c.nodes.filter((n) => n.kind === 'start' || !into.has(n.id)).map((n) => n.id)
}

/** The steps reached only through a way (hidden with it when it is crossed out). */
export function branchOf(c: WorkflowCopy, edgeId: string): Set<string> {
  const e = c.edges.find((x) => x.id === edgeId)
  if (!e) return new Set()
  const other = reach(c, roots(c), (x) => x.id === edgeId)
  return new Set([...reach(c, [e.to], () => false)].filter((id) => !other.has(id)))
}

/**
 * The tree as you see it: without the ways crossed out and the steps reached only through them. The same copy when
 * nothing is crossed out.
 */
export function liveCopy(c: WorkflowCopy): WorkflowCopy {
  if (!c.edges.some((e) => e.crossed)) return c
  const live = reach(c, roots(c), (e) => !!e.crossed)
  // the goal always stays: with every way to it crossed out, it waits for a new one
  const goals = new Set(c.nodes.filter((n) => n.kind === 'end').map((n) => n.id))
  const hidden = new Set([...reach(c, c.edges.filter((e) => e.crossed).map((e) => e.to), () => false)].filter((id) => !live.has(id) && !goals.has(id)))
  return { ...c, nodes: c.nodes.filter((n) => !hidden.has(n.id)), edges: c.edges.filter((e) => !e.crossed && !hidden.has(e.from) && !hidden.has(e.to)) }
}

/** The ways crossed out of a step. */
export const crossedOut = (c: WorkflowCopy, nodeId: string): { edge: WorkflowEdge; to?: WorkflowNode }[] =>
  c.edges.filter((e) => e.from === nodeId && e.crossed).map((edge) => ({ edge, to: c.nodes.find((n) => n.id === edge.to) }))

/** A reason without its closing full stop, to sit inside a line. */
const bare = (t: string): string => t.trim().replace(/[.\s]+$/, '')

/** The ways crossed out of a step, one line each, as Plotter reads them (only at the fork a run is on). */
export const crossedLines = (c: WorkflowCopy, nodeId: string): string[] =>
  crossedOut(c, nodeId).map(({ edge: e, to }) => `"${e.label || to?.label || e.to}": ${bare(e.crossed!.why)}${e.crossed!.unless ? ` (worth trying again if ${e.crossed!.unless})` : ''}`)

// ---------------------------------------------------------------- routes: one way through the tree

/** The forks in the order the tree reaches them (from Start down). */
function forkOrder(c: WorkflowCopy): string[] {
  const order: string[] = []
  const seen = new Set<string>()
  const todo = roots(c)
  while (todo.length) {
    const id = todo.shift()!
    if (seen.has(id)) continue
    seen.add(id)
    order.push(id)
    for (const e of c.edges) if (e.from === id && !e.loop) todo.push(e.to)
  }
  return order
}

/** A step with more than one way on (crossed-out ways count: a route that took one is still that route). */
const isFork = (c: WorkflowCopy, id: string): boolean => c.edges.filter((e) => e.from === id && !e.loop).length > 1

/** The ways a run took at the forks. */
export function routeOf(run: FollowRun, c: WorkflowCopy): Record<string, string> {
  const picks: Record<string, string> = {}
  for (const [id, s] of Object.entries(run.steps)) if (s.way && isFork(c, id) && c.edges.some((e) => e.id === s.way && e.from === id)) picks[id] = s.way
  return picks
}

/** A route's name from its picks, in tree order: each way's label (or the step it leads to). */
export function routeName(c: WorkflowCopy, picks: Record<string, string>): string {
  const label = (edgeId: string): string => {
    const e = c.edges.find((x) => x.id === edgeId)
    return e?.label || c.nodes.find((n) => n.id === e?.to)?.label || edgeId
  }
  return forkOrder(c).filter((id) => picks[id]).map((id) => label(picks[id]!)).join(' · ').slice(0, 80)
}

/** The routes you can follow on a copy: none through a crossed-out way, the most followed first. */
export function liveRoutes(wf: Pick<Workflow, 'routes' | 'copies'>, copyId: string): Route[] {
  const c = wf.copies.find((x) => x.id === copyId)
  if (!c) return []
  return (wf.routes ?? [])
    .filter((r) => r.copyId === copyId && Object.entries(r.picks).every(([f, e]) => c.edges.some((x) => x.id === e && x.from === f && !x.crossed)))
    .sort((a, b) => b.followed - a.followed || b.lastAt - a.lastAt)
}

/**
 * A run that ended, kept as a route: the same picks are the same route (followed once more); a run stopped part way
 * counts for the route it was on. A run that took no fork is no route.
 */
export function recordRoute(routes: Route[] | undefined, run: FollowRun, c: WorkflowCopy, now: number, newId: () => string): Route[] {
  const list = [...(routes ?? [])]
  const picks = routeOf(run, c)
  const keys = Object.keys(picks)
  if (!keys.length) return list
  const finished = c.nodes.some((n) => n.kind === 'end' && run.steps[n.id]?.state === 'done')
  const mine = list.filter((r) => r.copyId === c.id)
  const same = mine.find((r) => Object.keys(r.picks).length === keys.length && keys.every((k) => r.picks[k] === picks[k]))
  const part = finished ? undefined : (mine.filter((r) => keys.every((k) => r.picks[k] === picks[k])).sort((a, b) => b.followed - a.followed)[0] ?? undefined)
  const hit = same ?? part
  if (hit) list[list.indexOf(hit)] = { ...hit, name: routeName(c, hit.picks), followed: hit.followed + 1, finished: hit.finished + (finished ? 1 : 0), lastAt: now }
  else list.push({ id: newId(), copyId: c.id, picks, name: routeName(c, picks), followed: 1, finished: finished ? 1 : 0, lastAt: now })
  if (list.length <= ROUTE_CAP) return list
  const keep = new Set([...list].sort((a, b) => b.followed - a.followed || b.lastAt - a.lastAt).slice(0, ROUTE_CAP))
  return list.filter((r) => keep.has(r))
}

/** The steps and ways a route goes through: at its forks only its way, elsewhere every way on (live ones only). */
export function routeSpan(c: WorkflowCopy, picks: Record<string, string>): { nodes: Set<string>; edges: Set<string> } {
  const live = liveCopy(c)
  const edges = new Set<string>()
  const nodes = reach(live, roots(live), (e) => {
    const ok = !picks[e.from] || picks[e.from] === e.id
    if (ok) edges.add(e.id)
    return !ok
  })
  return { nodes, edges }
}

/**
 * The fork a step hangs from: the nearest decision above it, and its way that leads to the step. None when the step
 * is on a straight line (nothing to choose between above it).
 */
export function forkOf(c: WorkflowCopy, nodeId: string): { fork: WorkflowNode; edge: WorkflowEdge } | undefined {
  const seen = new Set([nodeId])
  let level = [nodeId]
  while (level.length) {
    const next: string[] = []
    for (const id of level)
      for (const e of c.edges) {
        if (e.to !== id || e.loop || e.crossed || seen.has(e.from)) continue
        const from = c.nodes.find((n) => n.id === e.from)
        if (!from) continue
        if (from.kind === 'decision' && waysOut(c, from.id).length > 1) return { fork: from, edge: e }
        seen.add(e.from)
        next.push(e.from)
      }
    level = next
  }
  return undefined
}

/**
 * Crossing out the way a step is done: the way into it from its fork; on a straight line the step becomes a way of a
 * new fork ("How to …") put in front of it, so another way can be drawn beside it. Ids for the new fork come from
 * newId. Returns the edits and the fork the run goes back to.
 */
export function crossEdits(c: WorkflowCopy, nodeId: string, crossed: Crossed, newId: (prefix: 's' | 'e') => string): { edits: WorkflowEdit[]; forkId: string; made: boolean } | null {
  const node = c.nodes.find((n) => n.id === nodeId)
  if (!node || node.kind === 'start' || node.kind === 'end') return null
  const f = forkOf(c, nodeId)
  // a step the ways join again at is not one fork's: it gets a fork of its own
  if (f && branchOf(c, f.edge.id).has(nodeId)) return { edits: [{ op: 'edge', copyId: c.id, edgeId: f.edge.id, patch: { crossed } }], forkId: f.fork.id, made: false }
  const forkId = newId('s')
  const into = c.edges.filter((e) => e.to === nodeId)
  const edits: WorkflowEdit[] = [{ op: 'add', copyId: c.id, node: { id: forkId, label: `How to ${node.label.charAt(0).toLowerCase()}${node.label.slice(1)}`.slice(0, 80), kind: 'decision' } }]
  for (const e of into) {
    edits.push({ op: 'disconnect', copyId: c.id, edgeId: e.id })
    edits.push({ op: 'connect', copyId: c.id, edge: { ...e, id: newId('e'), to: forkId } })
  }
  edits.push({ op: 'connect', copyId: c.id, edge: { id: newId('e'), from: forkId, to: nodeId, label: node.label.slice(0, 60), crossed } })
  return { edits, forkId, made: true }
}

/**
 * The run after a way was crossed out: the step it was on is skipped, and it waits at the fork for a way on (another
 * one, or a new one to be drawn). c is the copy with the way already crossed out.
 */
export function crossRun(run: FollowRun, c: WorkflowCopy, nodeId: string, forkId: string, now: number): FollowRun {
  const next: FollowRun = clone(run)
  delete next.ask
  if (next.at && next.at !== nodeId) next.steps[next.at] = { ...(next.steps[next.at] ?? { state: 'doing' }), state: 'skipped', doneAt: now }
  next.steps[nodeId] = { ...(next.steps[nodeId] ?? { state: 'doing' }), state: 'skipped', doneAt: now }
  delete next.steps[nodeId]!.wait
  if (!c.nodes.some((n) => n.id === forkId)) return next
  next.at = forkId
  next.steps[forkId] = { ...(next.steps[forkId] ?? {}), state: 'done', doneAt: now }
  // the way taken there failed: it is no longer this run's pick (nor its route's)
  delete next.steps[forkId]!.way
  delete next.endedAt
  return next
}

/** Where following starts: the first step after Start (or the first step there is). */
export function firstStep(full: WorkflowCopy): WorkflowNode | undefined {
  const c = liveCopy(full)
  const start = c.nodes.find((n) => n.kind === 'start')
  if (start) return waysOut(c, start.id)[0]?.to ?? c.nodes.find((n) => n.kind !== 'start')
  const targets = new Set(c.edges.map((e) => e.to))
  return c.nodes.find((n) => !targets.has(n.id)) ?? c.nodes[0]
}

/** A new run on a copy, on its first step. */
export function newRun(id: string, c: WorkflowCopy, now: number, chatId?: string, route?: Route): FollowRun {
  const first = firstStep(c)
  return { id, copyId: c.id, ...(chatId ? { chatId } : {}), startedAt: now, at: first?.id ?? null, steps: first ? { [first.id]: { state: 'doing', startedAt: now } } : {}, offMap: [], ...(route ? { route: { id: route.id, name: route.name, picks: { ...route.picks } } } : {}) }
}

/** What the run is on: a step of the map, or a detour (with the step it came from). */
export function runPlace(run: FollowRun, c: WorkflowCopy): { node?: WorkflowNode; detour?: Detour; from?: WorkflowNode } {
  if (!run.at) return {}
  const detour = run.detours?.find((d) => d.id === run.at)
  if (detour) return { detour, from: c.nodes.find((n) => n.id === detour.from) }
  return { node: c.nodes.find((n) => n.id === run.at) }
}

/** The map step the run is on or came from (a detour's own step), for the diagram's ring. */
export const runStepId = (run: FollowRun): string | null => run.detours?.find((d) => d.id === run.at)?.from ?? run.at

/** The latest check of what the run is on. */
export const lastCheck = (run: FollowRun): StepCheck | undefined => (run.at ? run.steps[run.at]?.checks?.at(-1) : undefined)

/**
 * Moves a run on: the step it is on is done or skipped (by a way out when given), and it goes to that way's step, the
 * only way out, or a step picked (to: go there freely). Reaching End (or nowhere left) finishes it. On a detour, done
 * or skipped goes back to the step it came from.
 */
export function moveRun(run: FollowRun, c: WorkflowCopy, m: { state?: 'done' | 'skipped'; way?: string; to?: string; now: number }): FollowRun {
  const next: FollowRun = clone(run)
  delete next.ask
  const cur = next.at
  if (cur && m.state) {
    next.steps[cur] = { ...(next.steps[cur] ?? { state: 'doing' }), state: m.state, doneAt: m.now, ...(m.way ? { way: m.way } : {}) }
    delete next.steps[cur]!.wait
  }
  const detour = next.detours?.find((d) => d.id === cur)
  let to: string | undefined = m.to && c.nodes.some((n) => n.id === m.to) ? m.to : undefined
  if (!to && detour && m.state) to = detour.from
  else if (!to && cur && m.state) {
    const ways = waysOut(liveCopy(c), cur)
    const pick = m.way ?? next.route?.picks[cur]
    to = (pick ? ways.find((w) => w.edge.id === pick) : ways.length === 1 ? ways[0] : undefined)?.to.id
    if (to && !m.way && pick) next.steps[cur]!.way = pick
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

/**
 * The Overseer's judgement on what the run is on: kept with it, and the run follows it. Done moves on (by its way at a
 * decision; a decision with no way given waits for the user's pick); not yet stays; change reroutes this run (another
 * way, a skip ahead) or puts a fix step in front (a detour). The map itself never changes here.
 */
export function judgeRun(run: FollowRun, c: WorkflowCopy, j: Judgement, now: number, newId: () => string, rules?: ProofRules): FollowRun {
  const at = run.at
  if (!at) return run
  const list = (v?: string[]): string[] | undefined => (v?.length ? v.map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, 8) : undefined)
  const check: StepCheck = { verdict: j.verdict, why: j.why.trim().slice(0, 600), ...(list(j.missing) ? { missing: list(j.missing)! } : {}), ...(list(j.beforeNext) ? { beforeNext: list(j.beforeNext)! } : {}), ...(j.progress ? { progress: true } : {}), ...(j.blocked ? { blocked: true } : {}), ...(j.blocked && j.onYou ? { onYou: true } : {}), ...(j.seen?.length ? { seen: j.seen.slice(0, 4) } : {}), ...(j.shots?.length ? { shots: j.shots.slice(0, 4) } : {}), at: now }
  let next: FollowRun = clone(run)
  delete next.ask
  const st = next.steps[at] ?? { state: 'doing' as const }
  // pictures stay on the latest check only, so a run's file stays small
  st.checks = [...(st.checks ?? []).map(({ seen: _seen, ...k }) => k), check].slice(-CHECKS_PER_STEP)
  delete st.wait
  next.steps[at] = st
  const ways = runPlace(next, c).node ? waysOut(liveCopy(c), at) : []
  const way = j.way ? ways.find((w) => w.edge.id === j.way) : undefined
  const step = placeChecked(next, c)
  const rule = step ? ruleFor(step, rules) : undefined
  if (j.verdict === 'done') {
    // passed, but this type of proof (or this step) needs your word too: it waits for you
    if (rule?.signOff === 'after' && step?.kind !== 'decision') {
      st.wait = 'you'
      return next
    }
    return moveRun(next, c, { state: 'done', ...(way ? { way: way.edge.id } : {}), now })
  }
  if (j.verdict === 'not_yet') return step && rule && !j.progress ? tryAgain(next, at, step, rule, !!(j.blocked && j.onYou)) : next
  if (j.detour?.label.trim()) {
    const from = runStepId(next) ?? at
    const d: Detour = { id: `d${newId()}`, label: j.detour.label.trim().slice(0, 80), ...(j.detour.roles?.length ? { roles: j.detour.roles } : {}), ...(j.detour.doneWhen?.trim() ? { doneWhen: j.detour.doneWhen.trim().slice(0, 300) } : {}), from }
    next.detours = [...(next.detours ?? []), d].slice(-DETOUR_CAP)
    next.at = d.id
    next.steps[d.id] = { state: 'doing', startedAt: now }
    return next
  }
  if (j.to && c.nodes.some((n) => n.id === j.to)) next = moveRun(next, c, { state: 'skipped', to: j.to, now })
  else if (way) next = moveRun(next, c, { state: 'done', way: way.edge.id, now })
  return next
}

/**
 * A not yet on a step AI roles work counts a try; past its tries it is stuck and waits for you. Blocked on you (an
 * install, a key) it waits at once: sending it back only had the builder say it was still blocked, twice.
 */
function tryAgain(run: FollowRun, at: string, step: Checked, rule: ProofRule, onYou = false): FollowRun {
  if (!aiWorked(step)) return run
  const st = run.steps[at]!
  st.tries = (st.tries ?? 0) + 1
  if (onYou || st.tries > rule.tries) st.wait = 'stuck'
  return run
}

/** Your own word on what the run is on: good moves on; not yet (with why) is kept as your check and sends it back. */
export function yourWordRun(run: FollowRun, c: WorkflowCopy, ok: boolean, why: string | undefined, now: number, rules?: ProofRules): FollowRun {
  const at = run.at
  if (!at) return run
  if (ok) return moveRun(run, c, { state: 'done', now })
  const next: FollowRun = clone(run)
  delete next.ask
  const st = next.steps[at] ?? { state: 'doing' as const }
  const text = (why ?? '').trim().slice(0, 600) || 'Not right yet.'
  st.checks = [...(st.checks ?? []), { verdict: 'not_yet' as const, why: text, missing: [text.slice(0, 200)], by: 'you' as const, at: now }].slice(-CHECKS_PER_STEP)
  delete st.wait
  next.steps[at] = st
  const step = placeChecked(next, c)
  return step ? tryAgain(next, at, step, ruleFor(step, rules)) : next
}

/** Try again after it got stuck: its tries start over. */
export function retryRun(run: FollowRun): FollowRun {
  if (!run.at || !run.steps[run.at]) return run
  const next: FollowRun = clone(run)
  const st = next.steps[run.at]!
  delete st.wait
  delete st.tries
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

/** An offer to change the workflow itself (the same text twice is kept once). */
export function offerRun(run: FollowRun, o: { text: string; kind: MapOffer['kind']; nodeId?: string }, id: string): FollowRun {
  const text = o.text.trim().slice(0, 400)
  if (!text || run.offers?.some((x) => x.text.toLowerCase() === text.toLowerCase())) return run
  const next: FollowRun = clone(run)
  next.offers = [...(next.offers ?? []), { id, text, kind: o.kind, ...(o.nodeId ? { nodeId: o.nodeId } : {}), state: 'open' as const }].slice(-OFFER_CAP)
  return next
}

export function offerStateRun(run: FollowRun, offerId: string, state: 'taken' | 'dropped'): FollowRun {
  const next: FollowRun = clone(run)
  next.offers = (next.offers ?? []).map((o) => (o.id === offerId ? { ...o, state } : o))
  return next
}

/** A way's words as a choice: its situation, or the step it goes to. */
export const wayLabel = (w: { edge: WorkflowEdge; to: WorkflowNode }): string => w.edge.label || w.to.label

/** How a role works a step of a followed workflow: fixed, so it is sent with the cached instructions (followNote says where it is). */
export const FOLLOW_GUIDE = 'Guide the user through this step in a short reply that ends with the choice in front of them. When the step is yours or another AI role\'s, offer to do it and do it once they say yes. You never decide a step is done: that is the Overseer\'s call, made against what done looks like and what really happened. When you have finished the work of a step, show what you made and call step_finished (with any doubt you have); the Overseer then checks it. When you tried and cannot finish it (a run keeps failing, something you need cannot be had), say so and call step_blocked with why: never pass off a stand-in as the real thing. Keep something worth remembering about this step with follow_note, and record with follow_off what the user does that the map does not have: that is fine, never steer them back. A way crossed out here was tried and failed, and the user does not see it: never suggest it; if what would make it worth trying again now holds (a key saved, a tool set up, the user says so), say so once and let them decide.'

/** How the Overseer judges: fixed, so it is cached (checkBrief says what it is judging). */
export const OVERSEER_GUIDE = `You are checking a step of a workflow the user is following. Judge only this step: its own result, against its done when (without one, against what the step's name asks for), from the evidence in this chat (what was made and shown, numbers, files, what the user said), never on a claim that it is done. Proof is only what Plotter recorded (the brief lists it, and pictures come attached): a role saying it made, ran or checked something is not proof. When the proof this step needs is not recorded, it is not yet, and missing names the proof needed (the run, the picture, the file). Judge as strictly as the brief says. Work that belongs to a later step is never missing here: name it in before_next. After a not yet, judge again against what you named then, and add something new only when it is broken or risky. Record your verdict with judge_step, which ends your reply (its reply is what the user reads, so write nothing before it):
- done: it meets what done looks like (or the user is satisfied and nothing important is missing). At a decision, give the way to go on by when the chat settled it. Name in before_next anything to sort out before the next step (a risk, something to prepare).
- not_yet: say exactly what is missing or wrong in missing, and how to get there; the step stays.
- change: the project does not fit the plan here, as happens in practice: reroute this run with way (another way) or to (skip ahead to a step), or put a fix step in front with detour (label, who works it, done_when). The workflow itself is not changed by this.
When what really happened should change the workflow for next time (a tip that worked, a missing step, a way that does not fit), offer it with offer_map_change in the same reply: the user decides.
When a flaw shows a rule every app should keep (not just this step's fix: text too small to read on a phone, a save with no feedback), add it to judge_step as lesson; it waits for the user's yes, so say so in a few words.
The reply is a few short sentences: the verdict first, then why, then the one next move. Do not do the work yourself.`

/**
 * How the Overseer checks a build step a coding AI worked (sent with that check only): it plays the game itself, as a
 * player, and judges only what a player sees and feels, never how it was made.
 */
export const PLAY_GUIDE = `This step was built by Claude Code, the engineer. Trust how it was made: never ask about code, commands or tests; judge only what a player gets. Check it by using it yourself with play: Plotter opens the game or app in a window of its own with an empty save of its own (you start as a new player; restart closes it and opens it again with that save, to see progress come back), and you act as a first-time player would (tap what is on screen by its text, type into a field, swipe, press keys, wait) and look, doing what the app itself tells a new player (its tutorial, a highlighted button, the goal on screen) rather than everything it lets you do. What you see while playing is the proof. When the part to check is reached only after a while, start there with jump (its places come with your first play, when it has any) rather than playing your way there; play from the start only when the Try it is about getting there. Plan a few actions a call and look at the end; use watch where something should move. First do what the step's Try it says, then a player's pass over what you saw: text cut off, overlapping or too small to read; a tap that does nothing; art missing, stretched or still a plain box; animation frozen, jumping or too fast; a hitch while it moves or right after a tap (the slowest frame play reports); a screen far from its mockup (mockup shows it, when there is one: the look to aim for, not a pixel match); errors it printed, also ones that never show on screen (one thing each, said as when it happens: it prints an error each time a habit is saved), unless plainly harmless (a missing page icon). Stop once you can judge (a few calls). Judge with judge_step in a player's words (Tapping Play does nothing; the level title runs off the right edge), missing as what a player would notice, one thing each. When it cannot be used at all, that is not yet, with why; when play says what it cannot do (an action its way in lacks), judge from what it can.`

/** A chat message as far as proof goes (shared/api ChatMessage has these). */
export interface ProofMessage {
  role: string
  speaker?: string
  attachments?: { kind: string; name: string; data: string }[]
  toolRuns?: { kind: string; title: string; code?: string; output?: string; error?: string; figures?: string[] }[]
  cc?: { steps: { kind: string; text: string; result?: { ok: boolean; out: string } }[] }
}

export interface Proof {
  /** What was recorded, one line each, newest last. */
  lines: string[]
  /** Pictures made or attached (data URLs), newest last: the Overseer sees them. */
  pictures: string[]
}

const PROOF_LINES = 12
const PROOF_PICTURES = 4
const clip = (t: string, n: number): string => (t.length > n ? `${t.slice(0, n)}…` : t)
const tail = (t: string, n: number): string => (t.length > n ? `…${t.slice(-n)}` : t)

/**
 * What Plotter itself recorded in a step's span of the chat: runs with their output, Claude Code's commands with
 * whether they passed, pictures and files made or attached. A role's words are not here: they are claims.
 */
export function proofOf(messages: ProofMessage[]): Proof {
  const lines: string[] = []
  const pictures: string[] = []
  for (const m of messages) {
    const who = m.role === 'user' ? 'You' : m.speaker === 'claude' ? 'Claude Code' : m.speaker || 'Plotter'
    const cc = who === 'Claude Code' ? who : `${who} (Claude Code)`
    for (const a of m.attachments ?? []) {
      lines.push(`${who} attached ${a.kind === 'image' ? 'the picture' : 'the file'} ${a.name}${a.kind === 'image' ? ' (attached below)' : ''}.`)
      if (a.kind === 'image' && a.data.startsWith('data:image/')) pictures.push(a.data)
    }
    for (const r of m.toolRuns ?? []) {
      if (r.kind === 'python') {
        const head = (r.code ?? '').split('\n').find((l) => l.trim() && !l.trim().startsWith('#'))?.trim() ?? ''
        lines.push(`${who} ran Python${head ? ` (${clip(head, 80)})` : ''}: ${r.error ? `failed: ${tail(r.error, 400)}` : `output: ${tail((r.output ?? '').trim() || '(none)', 400)}`}${r.figures?.length ? ` (${r.figures.length} figure${r.figures.length > 1 ? 's' : ''} below)` : ''}`)
      } else if (r.kind === 'image') lines.push(r.error ? `${who} tried to make a picture and it failed: ${clip(r.error, 200)}` : `${who} made a picture${r.code ? ` from "${clip(r.code, 160)}"` : ''} (attached below).`)
      else if (['page', 'prototype', 'flow', 'connector', 'side'].includes(r.kind)) lines.push(`${who}: ${clip(r.title, 120)}${r.error ? ` (failed: ${clip(r.error, 160)})` : ''}`)
      for (const f of r.figures ?? []) if (f.startsWith('data:image/')) pictures.push(f)
    }
    const steps = m.cc?.steps ?? []
    for (const st of steps) {
      if (st.kind === 'tool' && st.result) lines.push(`${cc} ran ${clip(st.text, 120)}: ${st.result.ok ? 'passed' : 'failed'}${st.result.out.trim() ? `, output: ${tail(st.result.out.trim(), 500)}` : ''}`)
      if (st.kind === 'image' && st.text.startsWith('data:image/')) pictures.push(st.text)
    }
    const changed = [...new Set(steps.filter((st) => st.kind === 'tool' && /^(Edit|Write) /.test(st.text)).map((st) => st.text.replace(/^(Edit|Write) /, '')))]
    if (changed.length) lines.push(`${cc} changed ${changed.slice(0, 12).join(', ')}${changed.length > 12 ? ` and ${changed.length - 12} more` : ''}.`)
  }
  return { lines: lines.slice(-PROOF_LINES), pictures: pictures.slice(-PROOF_PICTURES) }
}

const STRICT: Record<ProofRule['strict'], string> = {
  light: 'light: pass it when the core is shown; small gaps go to before_next',
  normal: 'normal: what done looks like must be shown',
  strict: 'strict: every point of what done looks like must be shown by recorded proof'
}

/** One step's line for a brief: its kind, who works it, tool and what done looks like. */
function stepBrief(n: WorkflowNode | { label: string; roles?: string[]; doneWhen?: string; kind?: WorkflowNodeKind; tool?: string; who?: string }, roleName: (id: string) => string): string {
  const doers = (n.roles ?? []).map((r) => (r === YOU ? 'the user, by hand' : roleName(r)))
  const kind = n.kind === 'decision' ? ' (a decision)' : n.kind === 'manual' ? ' (done by hand)' : n.kind === 'wait' ? ' (waiting)' : ''
  return `"${n.label}"${kind}. Done by: ${doers.length ? doers.join(', ') : 'Plotter'}${n.who ? `, with ${n.who}` : ''}${n.tool ? `. Tool: ${n.tool}` : ''}.${n.doneWhen ? ` Done when: ${n.doneWhen}.` : ''}`
}

const checkLine = (k: StepCheck): string => `${k.verdict === 'done' ? 'done' : k.verdict === 'not_yet' ? 'not yet' : 'change'}: ${k.why}${k.missing?.length ? ` Missing: ${k.missing.join('; ')}.` : ''}`

/**
 * What a chat following a workflow is told each reply: where it is and what comes next, never the whole map (it is
 * sent after the history, so the fixed instructions stay cached). roleName: a role id's name.
 */
export function followNote(wf: Workflow, run: FollowRun, roleName: (id: string) => string): string {
  const c = copyOf(wf, run.copyId)
  if (!c) return ''
  const name = (id: string): string => c.nodes.find((n) => n.id === id)?.label ?? run.detours?.find((d) => d.id === id)?.label ?? id
  const done = Object.entries(run.steps).filter(([, s]) => s.state === 'done' || s.state === 'skipped').map(([id, s]) => `${name(id)}${s.state === 'skipped' ? ' (skipped)' : ''}`)
  const lines = [`You are following the workflow "${wf.title}"${wf.goal ? ` (goal: ${wf.goal})` : ''} with the user${c.name && wf.copies.length > 1 ? `, its version "${c.name}"` : ''}.`]
  if (done.length) lines.push(`Done so far: ${done.slice(-12).join(', ')}${done.length > 12 ? ` and ${done.length - 12} before` : ''}.`)
  const { node, detour, from } = runPlace(run, c)
  if (!node && !detour) {
    lines.push('It is finished. Help with what the user asks; if they want to go again, they can start it again.')
    return lines.join('\n')
  }
  if (detour) lines.push(`Now, a fix step for this run only (the Overseer added it; back to "${from?.label ?? detour.from}" after): ${stepBrief(detour, roleName)}`)
  else lines.push(`Now: ${stepBrief(node!, roleName)}`)
  const step = node ?? from
  if (node?.note) lines.push(`About it: ${node.note}`)
  for (const t of (node?.tips ?? []).slice(0, 5)) lines.push(`Tip: ${t.text}${t.when ? ` (when ${t.when})` : ''}${t.source ? ` [from ${t.source.title}]` : ''}`)
  // what the Overseer said to sort out first, on the step this one came after
  const before = Object.values(run.steps).filter((s) => s.state === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))[0]?.checks?.at(-1)?.beforeNext
  if (before?.length && !detour) lines.push(`Before this step, the Overseer asked to sort out: ${before.join('; ')}.`)
  const k = lastCheck(run)
  if (k) lines.push(`The Overseer's last check of it: ${checkLine(k)}`)
  for (const n of (run.at ? (run.steps[run.at]?.notes ?? []) : []).slice(-3)) lines.push(`Note on it so far: ${n.text}`)
  if (step && !detour) {
    const live = liveCopy(c)
    const ways = waysOut(live, step.id)
    const crossed = crossedLines(c, step.id)
    if (ways.length > 1) lines.push(`Ways on: ${ways.map((w) => `${wayLabel(w)} → "${w.to.label}"${w.edge.tradeoff ? ` (gives up: ${w.edge.tradeoff})` : ''}`).join('; ')}.`)
    else if (ways.length === 1) {
      const after = waysOut(live, ways[0]!.to.id)[0]?.to
      lines.push(`Next: "${ways[0]!.to.label}"${after ? `, then "${after.label}"` : ''}.`)
    } else lines.push(crossed.length ? 'No way on is left here: a new way needs drawing (the user can ask the Workflow mapper).' : 'This is the last step.')
    for (const l of crossed) lines.push(`Crossed out here: ${l}`)
    const pick = run.route?.picks[step.id]
    const routeWay = pick ? ways.find((w) => w.edge.id === pick) : undefined
    if (routeWay && ways.length > 1) lines.push(`The user picked the route "${run.route!.name}": it goes "${wayLabel(routeWay)}" here; another way is their call.`)
  }
  return lines.join('\n')
}

/**
 * What the Overseer is told when it checks: the step in full with what done looks like, how it went (notes, earlier
 * checks, detours), what the user did off the map, and the next step with what done looks like there, so it can say
 * what to prepare. Sent after the history (it changes); the history itself is capped to this step's span.
 */
export function checkBrief(wf: Workflow, run: FollowRun, roleName: (id: string) => string, proof?: Proof, rules?: ProofRules): string {
  const c = copyOf(wf, run.copyId)
  if (!c) return ''
  const { node, detour, from } = runPlace(run, c)
  const name = (id: string): string => c.nodes.find((n) => n.id === id)?.label ?? run.detours?.find((d) => d.id === id)?.label ?? id
  const lines = [`Workflow "${wf.title}"${wf.goal ? ` (goal: ${wf.goal})` : ''}.`]
  const done = Object.entries(run.steps).filter(([, s]) => s.state !== 'doing').map(([id, s]) => `${name(id)}${s.state === 'skipped' ? ' (skipped)' : ''}`)
  if (done.length) lines.push(`Done so far: ${done.slice(-12).join(', ')}.`)
  if (!node && !detour) return [...lines, 'The run is finished: say how it went against the goal, and offer what should change in the workflow for next time.'].join('\n')
  lines.push(detour ? `Checking a fix step for this run (from "${from?.label ?? detour.from}"): ${stepBrief(detour, roleName)}` : `Checking: ${stepBrief(node!, roleName)}`)
  if (node && !node.doneWhen) lines.push('It has no "done when": judge by what the step\'s name asks for, and offer one with offer_map_change.')
  const checked = placeChecked(run, c)
  if (checked) {
    const kind = proofKindOf(checked)
    lines.push(`Proof needed: ${PROOF_KINDS.find((k) => k.kind === kind)!.means}. Strictness: ${STRICT[ruleFor(checked, rules).strict]}.`)
  }
  if (proof) lines.push(proof.lines.length ? `Recorded proof (by Plotter, newest last):\n${proof.lines.map((l) => `- ${l}`).join('\n')}` :'Recorded proof: nothing was recorded in this step (no runs, pictures or files).')
  if (node?.note) lines.push(`About it: ${node.note}`)
  const st = run.at ? run.steps[run.at] : undefined
  for (const n of (st?.notes ?? []).slice(-6)) lines.push(`Note (${n.by === 'you' ? 'the user' : roleName(n.by)}): ${n.text}`)
  for (const k of (st?.checks ?? []).slice(-3)) lines.push(`Your earlier check: ${checkLine(k)}`)
  const since = st?.startedAt ?? 0
  for (const o of run.offMap.filter((x) => x.at >= since).slice(-4)) lines.push(`Off the map meanwhile: ${o.text}`)
  const step = node ?? from
  if (step) {
    const ways = waysOut(liveCopy(c), step.id)
    for (const l of crossedLines(c, step.id)) lines.push(`Crossed out here (never reroute to it): ${l}`)
    if (ways.length > 1) lines.push(`Ways on (ids for judge_step way): ${ways.map((w) => `${w.edge.id} ${wayLabel(w)} → "${w.to.label}"${w.edge.tradeoff ? ` (gives up: ${w.edge.tradeoff})` : ''}`).join('; ')}.`)
    else if (ways[0]) lines.push(`Next step: ${stepBrief(ways[0].to, roleName)}`)
  }
  const later = c.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end' && !run.steps[n.id]).slice(0, 6)
  if (later.length) lines.push(`Steps not reached yet (ids for to): ${later.map((n) => `${n.id} "${n.label}"`).join(', ')}.`)
  const open = (run.offers ?? []).filter((o) => o.state === 'open')
  if (open.length) lines.push(`Already offered to change in the workflow: ${open.map((o) => o.text).join('; ')}.`)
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
    if (typeof e.area === 'string') {
      const area = e.area.trim().slice(0, 60)
      if (area) wf.area = area
      else delete wf.area
    }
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
      if (e.patch.crossed === null) delete ed.crossed
      else if (e.patch.crossed && typeof e.patch.crossed.why === 'string')
        ed.crossed = { why: e.patch.crossed.why.trim().slice(0, 300) || 'It did not work.', ...(e.patch.crossed.unless?.trim() ? { unless: e.patch.crossed.unless.trim().slice(0, 160) } : {}), at: Number(e.patch.crossed.at) || 0, ...(e.patch.crossed.runId ? { runId: String(e.patch.crossed.runId) } : {}) }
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
  return [`${n.id} ${n.label}`, n.kind !== 'step' ? n.kind : '', n.who ? `who: ${n.who}` : '', n.tool ? `tool: ${n.tool}` : '', n.roles?.length ? `roles: ${n.roles.join(', ')}` : '', n.doneWhen ? `done when: ${n.doneWhen}` : '', n.proof ? `proof: ${n.proof}` : '', n.rule?.signOff === 'after' ? 'yours after' : '', measureText(n.measures), n.tips?.length ? `${n.tips.length} tip${n.tips.length > 1 ? 's' : ''}` : '', n.ideas?.length ? `${n.ideas.length} idea${n.ideas.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' | ')
}

/** A crossed-out link as the mapper reads it: hidden from the user, never drawn or suggested again. */
const crossedMark = (x?: Crossed): string => (x ? ` (crossed out: ${bare(x.why)}${x.unless ? `; worth trying again if ${x.unless}` : ''})` : '')

/** One copy in a few lines: a line per step (id, name, kind, who, tool, measures), then the links. */
export function compactCopy(c: WorkflowCopy): string {
  const steps = c.nodes.map(stepLine)
  const links = c.edges.map((e) => `${e.from}→${e.to}${e.loop ? ' (back)' : ''}${e.label ? ` "${e.label}"` : ''}${e.tradeoff ? ` (gives up: ${e.tradeoff})` : ''}${crossedMark(e.crossed)}`)
  return `Copy "${c.name}" (${c.id})${c.about ? `: ${c.about}` : ''}\n${steps.join('\n') || '(no steps yet)'}${links.length ? `\nLinks: ${links.join(', ')}` : ''}`
}

/** The whole workflow as the mapper sees it when it joins (or when too much changed to list). */
export function compactWorkflow(wf: Workflow, copyId?: string): string {
  const open = copyOf(wf, copyId) ?? wf.copies[0]
  const others = wf.copies.filter((c) => c !== open)
  return [
    `[Workflow "${wf.title}" v${wf.version}${wf.goal ? `. Goal: ${wf.goal}` : ''}${wf.area ? `. Type of work: ${wf.area}` : ''}]`,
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
      return `${who} set the goal${op.title ? ` (title "${op.title}")` : ''}${op.goal ? `: ${op.goal}` : ''}${op.area ? ` (type of work: ${op.area})` : ''}`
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
      return `${who} linked ${op.edge.from}→${op.edge.to}${op.edge.loop ? ' (back)' : ''}${op.edge.label ? ` "${op.edge.label}"` : ''}${crossedMark(op.edge.crossed)}${where}`
    case 'disconnect':
      return `${who} unlinked ${op.before?.edge ? `${op.before.edge.from}→${op.before.edge.to}` : op.edgeId}${where}`
    case 'edge':
      return `${who} changed the link ${op.before?.edge ? `${op.before.edge.from}→${op.before.edge.to}` : op.edgeId}${op.patch.label !== undefined ? ` label "${op.patch.label}"` : ''}${op.patch.loop !== undefined ? (op.patch.loop ? ' to a back-and-forth' : ' to a forward link') : ''}${op.patch.crossed === null ? ' (crossed back in: worth trying again)' : crossedMark(op.patch.crossed)}${where}`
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

/** judge_step's lesson as a library line, or nothing when it names no known skill or no text. */
export const lessonLine = (raw: unknown): { kind: 'line'; skill: string; text: string; area?: string } | undefined => {
  if (!raw || typeof raw !== 'object') return undefined
  const l = raw as Record<string, unknown>
  const t = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const skill = t(l['skill'], 40)
  const text = t(l['text'], 600)
  const area = t(l['area'], 60)
  if (!text || !GUIDELINES.includes(skill)) return undefined
  return { kind: 'line', skill, text, ...(area ? { area } : {}) }
}

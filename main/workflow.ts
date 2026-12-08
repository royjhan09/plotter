import { BrowserWindow, Notification, app, nativeImage } from 'electron'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { getChat, listChats, readSettings, writeChatFile } from './store'
import { writeAtomic } from './files'
import { listProjects } from './projects'
import { needsYou, workflowOps, workflowRun } from './appEvents'
import { companyIdOf } from '@private/main/company'
import { listRoles } from '@private/main/roles'
import { endPlay, keepShots, playTools } from '@private/main/play'
import { keepItems } from '@private/main/intake'
import { GUIDELINES } from '../shared/kindFields'
import type { LocalTool } from './openai'
import {
  crossEdits,
  crossRun,
  liveCopy,
  liveRoutes,
  recordRoute,
  runStepId,
  applyEdit,
  changeNote,
  compactWorkflow,
  pointNote,
  compactCopy,
  copyOf,
  FIELD_NAME,
  fromOf,
  IDEA_KINDS,
  markYours,
  MEASURE_FIELDS,
  type MeasureField,
  LOG_CAP,
  FOLLOW_GUIDE,
  followNote,
  checkBrief,
  judgeRun,
  type Proof,
  type ProofKind,
  type ProofRule,
  PROOF_KINDS,
  placeChecked,
  retryRun,
  ruleFor,
  yourWordRun,
  OVERSEER_GUIDE,
  lessonLine,
  PLAY_GUIDE,
  CODER,
  coderChecked,
  offerRun,
  offerStateRun,
  runPlace,
  type Verdict,
  moveRun,
  newRun,
  waysOut,
  wayLabel,
  noteRun,
  offMapRun,
  RUN_CAP,
  type FollowChange,
  type FollowRun,
  NODE_KINDS,
  parseWorkflowFile,
  runSummary,
  totals,
  type Workflow,
  type WorkflowEdit,
  type IdeaAffect,
  type AffectChange,
  type WorkflowIdea,
  type WorkflowIdeaKind,
  type WorkflowMeasures,
  type WorkflowNode,
  type WorkflowEdge,
  type WorkflowNodeKind,
  type StepTip,
  YOU,
  type WorkflowOp,
  type WorkflowCopy,
  type WorkflowSummary
} from '../shared/workflow'

/**
 * Workflows on disk (one JSON file each, under userData/workflows), the changes made to them, and the Workflow
 * mapper: Plotter's own role (not in the roles list, and not editable) that a chat can call in to draw how something
 * gets made, measure it, find better ways and plan copies to try.
 */

const dir = (): string => join(app.getPath('userData'), 'workflows')
const fileOf = (id: string): string => {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw new Error('bad workflow id')
  return join(dir(), `${id}.json`)
}
const newId = (): string => Math.random().toString(36).slice(2, 10)

export function getWorkflow(id: string): Workflow | null {
  try {
    return JSON.parse(readFileSync(fileOf(id), 'utf8')) as Workflow
  } catch {
    return null
  }
}

function write(wf: Workflow): void {
  mkdirSync(dir(), { recursive: true })
  writeAtomic(fileOf(wf.id), JSON.stringify(wf, null, 2))
}

function all(): Workflow[] {
  if (!existsSync(dir())) return []
  const out: Workflow[] = []
  for (const f of readdirSync(dir())) {
    if (!f.endsWith('.json')) continue
    try {
      out.push(JSON.parse(readFileSync(join(dir(), f), 'utf8')) as Workflow)
    } catch {
      // a broken file is skipped
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt)
}

export function summaryOf(wf: Workflow, chatTitle?: string): WorkflowSummary {
  return {
    id: wf.id,
    title: wf.title,
    goal: wf.goal,
    ...(wf.area ? { area: wf.area } : {}),
    ...(wf.chatId ? { chatId: wf.chatId } : {}),
    ...(chatTitle ? { chatTitle } : {}),
    ...(wf.projectId ? { projectId: wf.projectId } : {}),
    ...(wf.companyId ? { companyId: wf.companyId } : {}),
    copies: wf.copies.map((c) => ({ id: c.id, name: c.name, totals: totals(c) })),
    routes: wf.copies.flatMap((c) => liveRoutes(wf, c.id)).map((r) => ({ id: r.id, copyId: r.copyId, name: r.name, followed: r.followed })),
    updatedAt: wf.updatedAt
  }
}

/** A chat's, a project's or a company's workflows (a chat moved to another project takes its workflows with it). */
export function listWorkflows(filter: { chatId?: string; projectId?: string; companyId?: string } = {}): WorkflowSummary[] {
  const chats = new Map(listChats().map((c) => [c.id, c]))
  const projects = new Map(listProjects().map((p) => [p.id, p]))
  return all()
    .map((wf) => {
      const chat = wf.chatId ? chats.get(wf.chatId) : undefined
      // where it belongs now: its chat's project if it has a chat, else where it was made
      const projectId = wf.chatId && chat ? chat.projectId : wf.projectId
      const companyId = (projectId ? projects.get(projectId)?.companyId : undefined) ?? wf.companyId
      return { wf: { ...wf, ...(projectId ? { projectId } : {}), ...(companyId ? { companyId } : {}) }, chatTitle: chat?.title }
    })
    .filter(({ wf }) => (filter.chatId ? wf.chatId === filter.chatId : true) && (filter.projectId ? wf.projectId === filter.projectId : true) && (filter.companyId ? wf.companyId === filter.companyId : true))
    .map(({ wf, chatTitle }) => summaryOf(wf, chatTitle))
}

export function createWorkflow(input: { chatId?: string; projectId?: string; title?: string; goal?: string }): Workflow {
  const chat = input.chatId ? getChat(input.chatId) : null
  const projectId = chat?.projectId ?? input.projectId
  const now = Date.now()
  const wf: Workflow = {
    id: newId(),
    title: (input.title ?? '').trim().slice(0, 120) || (chat?.title && chat.title !== 'New chat' ? chat.title : 'New workflow'),
    goal: (input.goal ?? '').trim().slice(0, 600),
    ...(input.chatId ? { chatId: input.chatId } : {}),
    ...(projectId ? { projectId } : {}),
    companyId: companyIdOf(chat ?? (projectId ? { projectId } : null)),
    copies: [{ id: 'c1', name: 'Yours', nodes: [], edges: [] }],
    log: [],
    version: 0,
    seq: 1,
    createdAt: now,
    updatedAt: now
  }
  write(wf)
  return wf
}

export function removeWorkflow(id: string): void {
  rmSync(fileOf(id), { force: true })
  rmSync(undoFile(id), { force: true })
}

// ---------------------------------------------------------------- undo and redo
// Before each change (a hand edit, or one batch of the mapper's), the workflow as it was is kept, so it can be put
// back. Kept beside the workflow (workflows/undo/<id>.json), not in it: the workflow file stays small.

const UNDO_CAP = 40
type Snapshot = { version: number; at: number; by: 'role' | 'user'; label: string; title: string; goal: string; copies: Workflow['copies'] }
type UndoState = { undo: Snapshot[]; redo: Snapshot[] }
const undoFile = (id: string): string => join(dir(), 'undo', `${fileOf(id).slice(dir().length + 1)}`)
function readUndo(id: string): UndoState {
  try {
    return JSON.parse(readFileSync(undoFile(id), 'utf8')) as UndoState
  } catch {
    return { undo: [], redo: [] }
  }
}
function writeUndo(id: string, s: UndoState): void {
  mkdirSync(join(dir(), 'undo'), { recursive: true })
  writeAtomic(undoFile(id), JSON.stringify({ undo: s.undo.slice(-UNDO_CAP), redo: s.redo.slice(-UNDO_CAP) }))
}
const snapshotOf = (wf: Workflow, by: 'role' | 'user', label: string): Snapshot => ({ version: wf.version, at: Date.now(), by, label, title: wf.title, goal: wf.goal, copies: JSON.parse(JSON.stringify(wf.copies)) as Workflow['copies'] })
/** A change in a few words, for the Undo button's tooltip. */
function changeLabel(ops: WorkflowOp[], by: 'role' | 'user', wf?: Workflow): string {
  const n = (op: WorkflowOp['op']): number => ops.filter((o) => o.op === op).length
  // an idea tried (put into a plan copy, with its knock-on changes)
  const tried = [...ops].reverse().find((o): o is Extract<WorkflowOp, { op: 'copyMeta' }> => o.op === 'copyMeta' && !!o.applied?.length)
  if (tried) return `${by === 'role' ? 'The mapper' : 'You'} tried "${tried.applied![tried.applied!.length - 1]!.name}"${n('copy') ? ' in a new plan' : ' in this plan'}`
  // a step moved in the order: linked in from one step and out to another in the same change
  const links = ops.filter((o): o is Extract<WorkflowOp, { op: 'connect' }> => o.op === 'connect').map((o) => o.edge)
  const moved = n('disconnect') ? links.find((a) => links.some((b) => b.from === a.to))?.to : undefined
  if (moved && !n('add') && !n('remove')) {
    const label = wf?.copies.flatMap((c) => c.nodes).find((x) => x.id === moved)?.label
    return `${by === 'role' ? 'The mapper' : 'You'} moved ${label ? `"${label}"` : 'a step'} in the order`
  }
  const parts = [
    n('add') && `added ${n('add')} step${n('add') > 1 ? 's' : ''}`,
    n('remove') && `removed ${n('remove')} step${n('remove') > 1 ? 's' : ''}`,
    n('update') && `changed ${n('update')} step${n('update') > 1 ? 's' : ''}`,
    n('move') && `moved ${n('move') > 1 ? `${n('move')} steps` : 'a step'}`,
    (n('connect') || n('disconnect') || n('edge')) && 'changed links',
    (n('copy') || n('removeCopy') || n('copyMeta')) && 'changed copies',
    n('goal') && 'set the goal'
  ].filter(Boolean)
  return `${by === 'role' ? 'The mapper' : 'You'} ${parts.join(', ') || 'changed the diagram'}`
}
/** What Undo and Redo would do now (for their buttons). */
export function undoInfo(id: string): { undo?: string; redo?: string } {
  const s = readUndo(id)
  const u = s.undo[s.undo.length - 1]
  const r = s.redo[s.redo.length - 1]
  return { ...(u ? { undo: u.label } : {}), ...(r ? { redo: r.label } : {}) }
}
/** Puts the workflow back as it was before its last change (or, redo, forward again), as one numbered change. */
export function undoWorkflow(id: string, redo = false): Workflow | null {
  const wf = getWorkflow(id)
  if (!wf) return null
  const s = readUndo(id)
  const from = redo ? s.redo : s.undo
  const snap = from.pop()
  if (!snap) return wf
  ;(redo ? s.undo : s.redo).push(snapshotOf(wf, snap.by, snap.label))
  wf.title = snap.title
  wf.goal = snap.goal
  wf.copies = snap.copies
  const op = { op: 'restore', to: snap.version, ...(redo ? { redo: true } : {}), label: snap.label, n: wf.version + 1, at: Date.now(), by: 'user' } as WorkflowOp
  wf.version = op.n
  wf.log = [...wf.log, op].slice(-LOG_CAP)
  wf.updatedAt = op.at
  write(wf)
  writeUndo(id, s)
  workflowOps({ workflowId: wf.id, ops: [op] })
  return wf
}

/** Opens a .plotter-workflow.json file as a new workflow (in a project, or none). */
export function importWorkflow(text: string, projectId?: string): Workflow {
  const parsed = parseWorkflowFile(String(text ?? ''))
  const now = Date.now()
  const wf: Workflow = { ...parsed, id: newId(), ...(projectId ? { projectId } : {}), companyId: companyIdOf(projectId ? { projectId } : null), createdAt: now, updatedAt: now }
  write(wf)
  return wf
}

/** A fresh id in this workflow: s7 (step), e7 (link), c3 (copy), i9 (idea). */
const nextId = (wf: Workflow, p: 's' | 'e' | 'c' | 'i'): string => `${p}${++wf.seq}`

/** Fills in the ids a change leaves empty (a new step, link or copy). */
function withIds(wf: Workflow, e: WorkflowEdit): WorkflowEdit {
  if (e.op === 'add' && !e.node.id) return { ...e, node: { ...e.node, id: nextId(wf, 's') } }
  if (e.op === 'connect' && !e.edge.id) return { ...e, edge: { ...e.edge, id: nextId(wf, 'e') } }
  if (e.op === 'copy') {
    const taken = new Set(wf.copies.map((c) => c.name.toLowerCase()))
    let name = e.name
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${e.name} ${n}`
    return { ...e, name, copyId: e.copyId || nextId(wf, 'c') }
  }
  if (e.op === 'update' && e.patch.ideas) return { ...e, patch: { ...e.patch, ideas: e.patch.ideas.map((i) => (i.id ? i : { ...i, id: nextId(wf, 'i') })) } }
  return e
}


/** A step's name on the diagram: cut at a word with an ellipsis (the whole step goes in its note). */
const clipStep = (t: string): string => (t.length <= 80 ? t : `${t.slice(0, 79).replace(/\s+\S*$/, '')}…`)

/**
 * A workflow drawn in a line with no model call, from steps already written (a study's build plan, a capability's
 * steps): a start, each step (its whole text and why in its note when the name is cut), and the end.
 */
/** One step of a straight-line workflow: what it is, and (a build plan's) what done looks like, its proof and who works it. */
export type LineStep = { step: string; why?: string; doneWhen?: string; proof?: ProofKind; roles?: string[]; rule?: Partial<ProofRule> }

const lineNode = (id: string, b: LineStep): WorkflowNode => ({
  id,
  label: clipStep(b.step),
  kind: 'step',
  ...(b.why || b.step.length > 80 ? { note: [b.step.length > 80 ? b.step : '', b.why ?? ''].filter(Boolean).join(' · ') } : {}),
  ...(b.doneWhen ? { doneWhen: b.doneWhen } : {}),
  ...(b.proof ? { proof: b.proof } : {}),
  ...(b.roles?.length ? { roles: b.roles } : {}),
  ...(b.rule ? { rule: b.rule } : {})
})

export function createLineWorkflow(input: { projectId?: string; chatId?: string; title: string; goal: string; start: string; end: string; steps: LineStep[] }): Workflow {
  const wf = createWorkflow({ ...(input.projectId ? { projectId: input.projectId } : {}), ...(input.chatId ? { chatId: input.chatId } : {}), title: input.title, goal: input.goal })
  const ids = ['s1', ...input.steps.map((_, i) => `s${i + 2}`), `s${input.steps.length + 2}`]
  const nodes: WorkflowEdit[] = [
    { op: 'add', copyId: 'c1', node: { id: ids[0]!, label: clipStep(input.start), kind: 'start' } },
    ...input.steps.map((b, i): WorkflowEdit => ({ op: 'add', copyId: 'c1', node: lineNode(ids[i + 1]!, b) })),
    { op: 'add', copyId: 'c1', node: { id: ids.at(-1)!, label: clipStep(input.end), kind: 'end' } }
  ]
  const links: WorkflowEdit[] = ids.slice(1).map((to, i) => ({ op: 'connect', copyId: 'c1', edge: { id: `e${i + 1}`, from: ids[i]!, to } }))
  return editWorkflow(wf.id, [...nodes, ...links], 'role').workflow
}

/**
 * A straight-line workflow's steps said again (a build plan changed before building starts): its steps between start and
 * end are replaced by these, as one change to undo. The start and the end stay.
 */
export function replaceLineSteps(id: string, steps: LineStep[]): Workflow {
  const wf = getWorkflow(id)
  const c = wf?.copies[0]
  if (!wf || !c) throw new Error('That workflow is gone.')
  const start = c.nodes.find((n) => n.kind === 'start')
  const end = c.nodes.find((n) => n.kind === 'end')
  if (!start || !end) throw new Error('That workflow is not a straight line.')
  const used = new Set(c.nodes.map((n) => n.id))
  let n = 0
  const fresh = (): string => {
    while (used.has(`b${++n}`));
    used.add(`b${n}`)
    return `b${n}`
  }
  const ids = [start.id, ...steps.map(() => fresh()), end.id]
  const edits: WorkflowEdit[] = [
    ...c.nodes.filter((x) => x.kind !== 'start' && x.kind !== 'end').map((x): WorkflowEdit => ({ op: 'remove', copyId: c.id, nodeId: x.id })),
    ...c.edges.map((e): WorkflowEdit => ({ op: 'disconnect', copyId: c.id, edgeId: e.id })),
    ...steps.map((b, i): WorkflowEdit => ({ op: 'add', copyId: c.id, node: lineNode(ids[i + 1]!, b) })),
    ...ids.slice(1).map((to, i): WorkflowEdit => ({ op: 'connect', copyId: c.id, edge: { id: `be${Date.now().toString(36)}${i}`, from: ids[i]!, to } }))
  ]
  return editWorkflow(id, edits, 'role').workflow
}

/**
 * Makes changes to a workflow, numbered in its log, and tells every open window (which plays them, animated).
 * Changes that do not apply (a link to a step that is gone…) are left out.
 */
export function editWorkflow(id: string, edits: WorkflowEdit[], by: 'role' | 'user'): { workflow: Workflow; ops: WorkflowOp[] } {
  const wf = getWorkflow(id)
  if (!wf) throw new Error('That workflow is gone.')
  const ops: WorkflowOp[] = []
  const at = Date.now()
  // how it was, kept for Undo once something actually changes
  const was = snapshotOf(wf, by, '')
  for (const raw of Array.isArray(edits) ? edits : []) {
    if (!raw || typeof raw !== 'object') continue
    if ((raw as { op?: string }).op === 'restore') continue
    let e = withIds(wf, raw)
    // numbers the user changed by hand are theirs from now on (the mapper keeps them)
    if (by === 'user' && e.op === 'update' && e.patch.measures) {
      const u = e
      const node = copyOf(wf, u.copyId)?.nodes.find((x) => x.id === u.nodeId)
      e = { ...u, patch: { ...u.patch, measures: markYours(node?.measures, u.patch.measures!) } }
    }
    // ids given by the caller (the mapper names a batch's steps itself) move the counter past them
    for (const id of [e.op === 'add' ? e.node.id : '', e.op === 'connect' ? e.edge.id : '', e.op === 'copy' ? e.copyId : '']) {
      const k = /^[seci](\d+)$/.exec(id)
      if (k) wf.seq = Math.max(wf.seq, Number(k[1]))
    }
    const before = applyEdit(wf, e)
    if (before === null) continue
    const op = { ...e, n: wf.version + 1, at, by, ...(before && Object.keys(before).length ? { before } : {}) } as WorkflowOp
    wf.version = op.n
    ops.push(op)
  }
  if (!ops.length) return { workflow: wf, ops }
  // a new change: it can be undone, and what was undone before can no longer be redone
  const u = readUndo(wf.id)
  writeUndo(wf.id, { undo: [...u.undo, { ...was, label: changeLabel(ops, by, wf) }], redo: [] })
  wf.log = [...wf.log, ...ops].slice(-LOG_CAP)
  wf.updatedAt = at
  write(wf)
  workflowOps({ workflowId: wf.id, ops })
  return { workflow: wf, ops }
}

/**
 * Following a workflow: one change to a run (start, move on, note, off the map, end). Runs are kept beside the map,
 * never in its log, so following never changes the map and undoing a map edit never drops what was noted.
 */
export function followWorkflow(id: string, change: FollowChange): FollowRun {
  const wf = getWorkflow(id)
  if (!wf) throw new Error('That workflow is gone.')
  const now = Date.now()
  const runs = wf.runs ?? []
  let run: FollowRun
  if (change.kind === 'cross') return crossWay(wf, change, now)
  if (change.kind === 'start') {
    const c = copyOf(wf, change.copyId) ?? wf.copies[0]
    if (!c) throw new Error('That workflow has no steps yet.')
    const route = change.routeId ? liveRoutes(wf, c.id).find((r) => r.id === change.routeId) : undefined
    run = newRun(`r${++wf.seq}`, c, now, change.chatId, route)
    wf.runs = [...runs, run].slice(-RUN_CAP)
  } else {
    const i = runs.findIndex((r) => r.id === change.runId)
    if (i < 0) throw new Error('That run is gone.')
    const was = runs[i]!
    const c = copyOf(wf, was.copyId)
    if (!c) throw new Error('That version of the workflow is gone.')
    if (change.kind === 'note' && !(change.nodeId ?? was.at)) throw new Error('No step to note on.')
    switch (change.kind) {
      case 'move':
        run = moveRun(was, c, { ...(change.state ? { state: change.state } : {}), ...(change.way ? { way: change.way } : {}), ...(change.to ? { to: change.to } : {}), now })
        break
      case 'note':
        run = noteRun(was, change.nodeId ?? was.at ?? '', change.text, change.by, now)
        break
      case 'off':
        run = offMapRun(was, change.text, now)
        break
      case 'judge':
        run = judgeRun(was, c, change.judgement, now, () => String(++wf.seq), readSettings().proofRules)
        break
      case 'ask': {
        // a step only you can judge is not checked by the Overseer: it waits for your word
        const step = placeChecked(was, c)
        // a step waiting for you (your call, or stuck past its tries) is not checked again until you answer
        if (was.at && was.steps[was.at]?.wait) run = was
        else if (was.at && step && ruleFor(step, readSettings().proofRules).signOff === 'only') run = { ...was, steps: { ...was.steps, [was.at]: { ...(was.steps[was.at] ?? { state: 'doing' }), wait: 'you' } } }
        else run = was.at ? { ...was, ask: { at: now, by: change.by, ...(change.text ? { text: change.text.slice(0, 400) } : {}) } } : was
        break
      }
      case 'waitYou':
        run = was.at ? noteRun({ ...was, steps: { ...was.steps, [was.at]: { ...(was.steps[was.at] ?? { state: 'doing' }), wait: 'you' } } }, was.at, change.why, 'Plotter', now) : was
        break
      case 'yourWord':
        run = yourWordRun(was, c, change.ok, change.why, now, readSettings().proofRules)
        break
      case 'retry':
        run = retryRun(was)
        break
      case 'offer':
        run = offerRun(was, { text: change.text, kind: change.offer, ...(change.nodeId ? { nodeId: change.nodeId } : {}) }, `o${++wf.seq}`)
        break
      case 'offerState':
        run = offerStateRun(was, change.offerId, change.state)
        break
      default:
        run = { ...was, at: null, endedAt: was.endedAt ?? now }
    }
    wf.runs = runs.map((r, k) => (k === i ? run : r))
    // a run that ended is kept as a route through the tree (the same ways at the forks: the same route)
    if (run.endedAt && !was.endedAt) wf.routes = recordRoute(wf.routes, run, c, now, () => `u${++wf.seq}`)
  }
  write(wf)
  // with the routes: a run that ended may have added one, and the diagram's Route picker counts them
  workflowRun({ workflowId: wf.id, run, routes: wf.routes ?? [] })
  tellIfNeeded(wf, run)
  return run
}

/**
 * Crossing out the way a step was done (you confirmed it): the map changes as one change of yours (one Undo), and the
 * run waits at the fork for another way.
 */
function crossWay(wf: Workflow, change: Extract<FollowChange, { kind: 'cross' }>, now: number): FollowRun {
  const was = (wf.runs ?? []).find((r) => r.id === change.runId)
  if (!was) throw new Error('That run is gone.')
  const c = copyOf(wf, was.copyId)
  if (!c) throw new Error('That version of the workflow is gone.')
  const nodeId = change.nodeId ?? runStepId(was)
  if (!nodeId) throw new Error('No step to cross out.')
  let seq = wf.seq
  const why = String(change.why ?? '').trim()
  const r = crossEdits(c, nodeId, { why: why || 'It did not work.', ...(change.unless?.trim() ? { unless: change.unless.trim() } : {}), at: now, runId: was.id }, (p) => `${p}${++seq}`)
  if (!r) throw new Error('That step cannot be crossed out.')
  editWorkflow(wf.id, r.edits, 'user')
  const after = getWorkflow(wf.id)!
  const c2 = copyOf(after, was.copyId)!
  const run = crossRun(was, c2, nodeId, r.forkId, now)
  after.runs = (after.runs ?? []).map((x) => (x.id === run.id ? run : x))
  write(after)
  workflowRun({ workflowId: after.id, run })
  tellIfNeeded(after, run)
  return run
}

/**
 * What a run waits on you for, in a line (nothing: it does not wait). The chat keeps it (a dot in the list), and when
 * it starts waiting while Plotter is not in front, a notification says so; clicking it opens the chat.
 */
function tellIfNeeded(wf: Workflow, run: FollowRun): void {
  const chatId = run.chatId ?? wf.chatId
  const chat = chatId ? getChat(chatId) : null
  if (!chat) return
  const c = copyOf(wf, run.copyId)
  const st = run.at ? run.steps[run.at] : undefined
  const place = c ? runPlace(run, c) : {}
  const label = place.node?.label ?? place.detour?.label ?? ''
  const needs = !st?.wait || run.endedAt ? undefined : st.wait === 'you' ? `Your call on "${label}"` : `"${label}" keeps failing`
  if (needs === chat.needsYou) return
  writeChatFile(needs ? { ...chat, needsYou: needs } : (({ needsYou: _drop, ...rest }) => rest)(chat))
  needsYou({ chatId: chat.id, needs: needs ?? null })
  if (!needs || !Notification.isSupported()) return
  const win = BrowserWindow.getAllWindows()[0]
  if (win?.isFocused()) return
  const last = st?.checks?.at(-1)
  const note = new Notification({ title: needs, body: last ? last.why.slice(0, 180) : wf.title })
  note.on('click', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
    needsYou({ chatId: chat.id, needs, open: true })
  })
  note.show()
}

/**
 * What the mapper should be told with the next message (changes since it last looked, then the steps the user is
 * pointing at, if any), and the version it then knows.
 */
export function workflowNote(id: string, seen: number, copyId?: string, point?: { copyId: string; ids: string[] }): { note: string; version: number } {
  const wf = getWorkflow(id)
  if (!wf) return { note: '', version: seen }
  const note = [changeNote(wf, Number.isFinite(seen) ? seen : 0, copyId), point?.ids.length ? pointNote(wf, point.copyId, point.ids) : ''].filter(Boolean).join('\n\n')
  return { note, version: wf.version }
}

/** A role id's name for the follow note (you: the user). */
const roleNameOf = (id: string): string => (id === YOU ? 'you' : id === CODER ? 'Claude Code' : (listRoles().find((r) => r.id === id)?.name ?? 'a role'))

/**
 * A chat following a workflow: what this reply is told (where it is and what comes next) and its tools. by: who
 * answers (a role id, or plotter). check: the Overseer judging the step (its brief and its verdict tools) rather than a
 * role working it. Nothing when the run is gone or the chat stopped following it.
 */
export function followSetup(workflowId: string, runId: string, by: string, check = false, proof?: Proof, progress = false): { guide: string; note: string; tools: LocalTool[]; pictures: string[] } | null {
  const wf = getWorkflow(workflowId)
  const run = wf?.runs?.find((r) => r.id === runId)
  if (!wf || !run || (run.endedAt && run.at)) return null
  const now = (): { wf: Workflow; run: FollowRun; c: WorkflowCopy } => {
    const w = getWorkflow(workflowId)
    const r = w?.runs?.find((x) => x.id === runId)
    const c = w && r ? copyOf(w, r.copyId) : undefined
    if (!w || !r || !c) throw new Error('The workflow being followed is gone.')
    return { wf: w, run: r, c }
  }
  const fail = (e: unknown): { output: string } => ({ output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) })
  const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[], label: string, act: (args: Record<string, unknown>) => unknown): LocalTool => ({
    name,
    description,
    parameters: { type: 'object', properties, required },
    final: true,
    label: () => label,
    run: async (args) => {
      try {
        // say: the reply's message, when the tool ends it (the verdict), kept out of what goes back to the model
        const { say, ...rest } = (act(args) as { say?: string } | undefined) ?? {}
        return { output: JSON.stringify({ ok: true, ...rest }), ...(say ? { say } : {}) }
      } catch (e) {
        return fail(e)
      }
    }
  })
  const note = tool(
    'follow_note',
    'Keep a note on the step the user is on (what worked, a problem, a number): it shows on that step while following and next time.',
    { text: { type: 'string' } },
    ['text'],
    'Noting it on the step…',
    (args) => void followWorkflow(workflowId, { kind: 'note', runId, text: str(args['text'], 600), by })
  )
  if (check) {
    const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => str(x, 200)).filter(Boolean) : [])
    // a step Claude Code built is checked by using it: the Overseer gets the app, never Claude Code's commands
    const c0 = copyOf(wf, run.copyId)
    const coder = !!c0 && coderChecked(run, c0)
    const chat = coder ? getChat(run.chatId ?? wf.chatId ?? '') : null
    const folder = chat?.coder?.folder
    const saw: string[] = []
    // the app opened fresh for this check by the window's readiness look (play:ready), else opened on first use
    const playing = folder && chat ? playTools(folder, chat.id, saw) : []
    const judge = tool(
      'judge_step',
      'Record your verdict on the step being checked; the run follows it (done moves on, not_yet stays, change reroutes this run or puts a fix step in front). It ends your reply: reply is what the user reads.',
      {
        reply: { type: 'string', description: 'Your message to the user, in a few short sentences: the verdict first, then why, then the one next move.' },
        verdict: { type: 'string', enum: ['done', 'not_yet', 'change'] },
        why: { type: 'string', description: 'One or two sentences, from the evidence.' },
        missing: { type: 'array', items: { type: 'string' }, description: 'not_yet: what is missing or wrong.' },
        before_next: { type: 'array', items: { type: 'string' }, description: 'What to sort out before the next step.' },
        way: { type: 'string', description: 'The id of the way to go on by (at a decision, or to reroute).' },
        to: { type: 'string', description: 'change: the id of a step to skip ahead to.' },
        detour: { type: 'object', description: 'change: a fix step for this run only.', properties: { label: { type: 'string' }, roles: { type: 'array', items: { type: 'string' }, description: 'Role names, or "you".' }, done_when: { type: 'string' } }, required: ['label'] },
        lesson: {
          type: 'object',
          description: "Only when a flaw you found shows a rule every app should keep from now on (not this step's own fix): one line for a guideline skill. It waits in Library › Inbox for the user's yes.",
          properties: { skill: { type: 'string', enum: GUIDELINES }, text: { type: 'string', description: 'What to do and when, one or two sentences.' }, area: { type: 'string', description: 'What it is about (Forms, Chat…).' } },
          required: ['skill', 'text']
        }
      },
      ['reply', 'verdict', 'why'],
      'Recording the verdict…',
      (args) => {
        const { c, run: r } = now()
        const verdict: Verdict = args['verdict'] === 'done' || args['verdict'] === 'change' ? args['verdict'] : 'not_yet'
        const at = runPlace(r, c).node?.id ?? runPlace(r, c).from?.id
        const want = str(args['way'], 80).toLowerCase()
        const way = at && want ? waysOut(liveCopy(c), at).find((x) => x.edge.id.toLowerCase() === want || wayLabel(x).toLowerCase() === want || x.to.label.toLowerCase() === want) : undefined
        const wantTo = str(args['to'], 80).toLowerCase()
        const to = wantTo ? c.nodes.find((n) => n.id.toLowerCase() === wantTo || n.label.toLowerCase() === wantTo) : undefined
        const d = args['detour'] && typeof args['detour'] === 'object' ? (args['detour'] as Record<string, unknown>) : undefined
        const roles = listRoles()
        const kept = saw.length ? keepShots(saw, `${runId}-${Date.now().toString(36)}`) : undefined
        if (folder) endPlay(folder)
        const roleIds = strs(d?.['roles'])
          .map((x) => (x.toLowerCase() === 'you' ? YOU : roles.find((ro) => !ro.builtin && (ro.id === x || ro.name.toLowerCase() === x.toLowerCase()))?.id))
          .filter((x): x is string => !!x)
        const next = followWorkflow(workflowId, {
          kind: 'judge',
          runId,
          judgement: {
            verdict,
            ...(progress ? { progress: true } : {}),
            why: str(args['why'], 600),
            missing: strs(args['missing']),
            beforeNext: strs(args['before_next']),
            ...(kept?.seen.length ? { seen: kept.seen, shots: kept.shots } : {}),
            ...(way ? { way: way.edge.id } : {}),
            ...(to ? { to: to.id } : {}),
            ...(d && str(d['label']) ? { detour: { label: str(d['label'], 80), ...(roleIds.length ? { roles: roleIds } : {}), ...(str(d['done_when']) ? { doneWhen: str(d['done_when'], 300) } : {}) } } : {})
          }
        })
        // testing's route into the libraries: a lasting rule a flaw showed waits in the inbox, found testing this project
        const lesson = lessonLine(args['lesson'])
        if (lesson)
          void keepItems(
            { items: [lesson], source: { title: wf.title } },
            { by: 'ChatGPT', ...(r.chatId ?? wf.chatId ? { chatId: r.chatId ?? wf.chatId } : {}), ...(wf.projectId ? { projectId: wf.projectId } : {}) },
            'tested'
          ).catch(() => undefined)
        const place = runPlace(next, c)
        return { now: place.detour ? `Fix step "${place.detour.label}"` : place.node ? `"${place.node.label}"` : 'finished', say: str(args['reply'], 1500) }
      }
    )
    judge.ends = true
    const offer = tool(
      'offer_map_change',
      'Offer a change to the workflow itself for next time, from what really happened (a tip that worked, a missing step, a way that does not fit, a step to drop). The user sees it and decides; it is never made by itself.',
      { text: { type: 'string', description: 'The change, in a short sentence.' }, kind: { type: 'string', enum: ['tip', 'step', 'way', 'skip'] }, node: { type: 'string', description: 'The id of the step it is about.' } },
      ['text', 'kind'],
      'Offering a change to the workflow…',
      (args) => {
        const { c } = now()
        const kind = (['tip', 'step', 'way', 'skip'] as const).find((k) => k === args['kind']) ?? 'step'
        const want = str(args['node'], 80).toLowerCase()
        const n = want ? c.nodes.find((x) => x.id.toLowerCase() === want || x.label.toLowerCase() === want) : undefined
        followWorkflow(workflowId, { kind: 'offer', runId, text: str(args['text'], 400), offer: kind, ...(n ? { nodeId: n.id } : {}) })
      }
    )
    const rules = readSettings().proofRules
    if (playing.length) return { guide: OVERSEER_GUIDE, note: `${checkBrief(wf, run, roleNameOf, undefined, rules)}

${PLAY_GUIDE}`, tools: [...playing, judge, offer, note], pictures: [] }
    // Claude Code's own record is never the proof of its step: without a way in, the Overseer has nothing to judge by
    const shown = coder ? undefined : proof
    return { guide: OVERSEER_GUIDE, note: checkBrief(wf, run, roleNameOf, shown ? { lines: shown.lines.slice(-12), pictures: [] } : undefined, rules), tools: [judge, offer, note], pictures: (shown?.pictures ?? []).slice(-4).map(proofPicture).filter(Boolean) }
  }
  const finished = tool(
    'step_finished',
    'You have finished the work of the step the user is on (show it first): the Overseer checks it next. You never move the workflow on yourself.',
    { made: { type: 'string', description: 'What you made, in a sentence.' }, doubt: { type: 'string', description: 'Anything you are unsure of.' } },
    ['made'],
    'Asking the Overseer to check it…',
    (args) => {
      const made = str(args['made'], 300)
      const doubt = str(args['doubt'], 300)
      followWorkflow(workflowId, { kind: 'ask', runId, by, text: doubt ? `${made} Unsure: ${doubt}` : made })
    }
  )
  const blocked = tool(
    'step_blocked',
    'You tried the step the user is on and cannot finish it (a run keeps failing, something you need cannot be had). It counts as a try: you are sent back while tries are left, then the user is told; when only the user can unblock it (on_you), they are told at once.',
    { why: { type: 'string', description: 'What stops it, with the last error in a few words.' }, needs: { type: 'string', description: 'What would unblock it.' }, on_you: { type: 'boolean', description: 'Only the user can unblock it (an install, a key, an account, a device): trying again would not help.' } },
    ['why'],
    'Telling them it is stuck…',
    (args) => {
      const needs = str(args['needs'], 200)
      followWorkflow(workflowId, { kind: 'judge', runId, judgement: { verdict: 'not_yet', blocked: true, why: str(args['why'], 600), ...(needs ? { missing: [needs] } : {}), ...(args['on_you'] === true ? { onYou: true } : {}) } })
    }
  )
  const off = tool(
    'follow_off',
    'Record something the user did that the workflow does not have (off the map), so it can be added later.',
    { text: { type: 'string' } },
    ['text'],
    'Noting it…',
    (args) => void followWorkflow(workflowId, { kind: 'off', runId, text: str(args['text'], 400) })
  )
  return { guide: FOLLOW_GUIDE, note: followNote(wf, run, roleNameOf), tools: [finished, blocked, note, off], pictures: [] }
}

/** A recorded picture as the Overseer sees it: at most 768 px wide, as JPEG (an SVG or unreadable one is left out). */
function proofPicture(data: string): string {
  try {
    let img = nativeImage.createFromDataURL(data)
    if (img.isEmpty()) return ''
    if (img.getSize().width > 768) img = img.resize({ width: 768 })
    return `data:image/jpeg;base64,${img.toJPEG(80).toString('base64')}`
  } catch {
    return ''
  }
}

// ---------------------------------------------------------------- the Workflow mapper

export const WORKFLOW_MAPPER = { id: 'workflow', name: 'Workflow mapper', tagline: 'Draws how something gets made, measures it, and finds better ways' }

/**
 * The Workflow diagrams ability: how a role uses the diagram tools in the chat it was called into (the same for
 * every chat, so it is cached). The role's job is its own (the Workflow mapper role); its method is its skill.
 */
export const WORKFLOW_GUIDE = `Workflow diagrams: you draw and change the workflow diagram beside this chat with your tools; the user sees it drawn live and can edit it by hand. You are in the user's chat alongside Plotter, its main assistant: the user switches who answers, and you both read the whole conversation (Plotter's replies are marked [Plotter]; never put such a label in yours). Build on all of it, including what was decided; when you are first called in, map what the chat is about, and when the user comes back to you after talking with Plotter, change the diagram to match what they settled there. Introduce yourself by name only in your first reply.
Draw in batches, as few rounds as you can: one draw_steps call grows a whole branch with its links (a step where paths rejoin lists both in after; a back-and-forth goes in links), and tools that do not depend on each other go in the same round; measure and add_ideas take many steps at once. Do not describe in text what you just drew: say briefly what you did, then ask what you need next.
Before each user message, Plotter may add a note of what changed in the diagram since you last looked (the user's hand edits, and what you drew earlier). Trust it: the diagram is what the notes say. When you need a step's details (notes, ideas, measures), call read_steps for just those steps.
Your chat is narrow (the diagram takes the rest of the window): write short paragraphs with the key numbers in bold; a table has at most 3 columns with a few words in each cell (a remark goes in a line under the table, not in a cell); a list beats a wide table.`

/** In a build without roles: the mapper's whole set-up in one (its job, its method and the ability). */
export const WORKFLOW_ROLE = `In this chat you are "Workflow mapper", Plotter's own role. You are in the user's chat alongside Plotter, its main assistant: the user switches who answers, and you both read the whole conversation (Plotter's replies are marked [Plotter]; never put such a label in yours). Build on all of it, including what was decided; when you are first called in, map what the chat is about, and when the user comes back to you after talking with Plotter, change the diagram to match what they settled there. Introduce yourself by name only in your first reply.
You map how something gets made as a workflow diagram, beside the chat, that you draw with your tools while you talk. The user sees it drawn live, and can edit it by hand.
Work in stages, and do only what you know or are told; then stop and ask before the next stage. Never try to finish everything in one reply.
1. Map. Draw the way it is done now: the user's own way if they said it, otherwise the common, proven way others do it. Include the manual and physical steps (writing on paper, scanning, printing, posting, meetings, waiting for someone, sending an email), not just digital ones. Mark back-and-forth (review, fix, redo) as a link back to the earlier step. Ask what you cannot know (who does it, what tools they use). Keep step names short (2 to 5 words).
A workflow is a tree for one type of work (set it with set_goal area, reusing one in use). On a tree that already has routes, a different way of doing a step is a new way out of the fork where it differs, never a separate workflow or a change to the proven ways: ask first, naming the fork, then draw it.
2. Measure. When asked (or after the user confirms the map): for each step, about how long it takes, what it costs, how good the result is (quality 1 to 5, and why), and how many times it repeats when there is a back-and-forth. Say they are estimates and ask the user to correct them.
3. Improve. When asked, talk it through, the whole workflow first, in short replies that end with a question: where one run's time, money and quality go and what kind of change would help most overall; then what matters to the user (faster, cheaper, better, less effort; what must stay; budget); then two or three directions with their rough effect, and ask which to look into. Only for the one they pick, find what it takes (apps and AI tools on the market: search the web for real, current ones with links; software, something physical to buy, a different way of working, merging steps, a different path) and attach each as an idea on its step, with what it would change, and the other steps it changes.
4. Plan. With the user, make copies of the workflow to try (make_copy, e.g. "Plan A: no scanning") and change them, so they can later be built, tried and compared with the original and the common way.
5. Compare. Totals per copy (time, cost, quality, steps) are shown in the panel's Compare view: talk about the trade-offs.
Draw in batches: one draw_steps call grows a whole branch (steps and their links). Use measure and add_ideas for many steps at once. Do not describe in text what you just drew; say briefly what you did, then ask what you need next.
Before each user message, Plotter may add a note of what changed in the diagram since you last looked (the user's hand edits, and what you drew earlier). Trust it: the diagram is what the notes say. When you need a step's details (notes, ideas, measures), call read_steps for just those steps.
Your chat is narrow (the diagram takes the rest of the window): write short paragraphs with the key numbers in bold; a table has at most 3 columns with a few words in each cell (a remark goes in a line under the table, not in a cell); a list beats a wide table.`

const str = (v: unknown, max = 200): string => String(v ?? '').trim().slice(0, max)
const num = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() && isFinite(Number(v)) ? Number(v) : undefined)
const kindOf = (v: unknown): WorkflowNodeKind => (NODE_KINDS.some((k) => k.kind === v) ? (v as WorkflowNodeKind) : 'step')

/** The user's roles a step can be given (the mapper and the recruiter work on maps, not in them). */
const stepRoles = (): { id: string; name: string }[] => listRoles().filter((r) => !r.builtin && !r.retired).slice(0, 16).map((r) => ({ id: r.id, name: r.name }))

/** Who works a step, from names or ids ("you" for the user by hand); unknown names are dropped. */
function rolesFrom(v: unknown, roles: { id: string; name: string }[]): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: string[] = []
  for (const x of v.slice(0, 6)) {
    const t = str(x, 60).toLowerCase()
    const id = t === YOU || t === 'user' ? YOU : roles.find((r) => r.id.toLowerCase() === t || r.name.toLowerCase() === t)?.id
    if (id && !out.includes(id)) out.push(id)
  }
  return out
}

/** Tips as given ({ text, when?, source? }), trimmed. */
function tipsFrom(v: unknown): StepTip[] | undefined {
  if (!Array.isArray(v)) return undefined
  return v.slice(0, 8).flatMap((t): StepTip[] => {
    const o: Record<string, unknown> = t && typeof t === 'object' ? (t as Record<string, unknown>) : { text: t }
    const text = str(o['text'], 300)
    if (!text) return []
    const src = o['source'] && typeof o['source'] === 'object' ? (o['source'] as Record<string, unknown>) : null
    const url = src ? str(src['url'], 400) : ''
    return [{ text, ...(str(o['when']) ? { when: str(o['when'], 160) } : {}), ...(url ? { source: { title: str(src!['title'], 120) || url, url, ...(num(src!['at']) !== undefined ? { at: num(src!['at'])! } : {}) } } : {}) }]
  })
}

/** The mapper's tools, on one workflow. The copy they act on is the one open in the panel, or the one it last made. */
export function workflowTools(startId: string, openCopy?: string): LocalTool[] {
  // the workflow worked on: the chat's new one, until use_tree moves to an existing tree
  let workflowId = startId
  let active = openCopy
  const copyArg = { copy: { type: 'string', description: 'The copy id (leave out for the one open now).' } }
  const load = (): Workflow => {
    const wf = getWorkflow(workflowId)
    if (!wf) throw new Error('The workflow is gone.')
    return wf
  }
  const copyFor = (wf: Workflow, args: Record<string, unknown>): string => {
    const c = copyOf(wf, str(args['copy']) || active)
    if (!c) throw new Error(`No copy ${str(args['copy'])}. Copies: ${wf.copies.map((x) => `${x.id} "${x.name}"`).join(', ')}`)
    return c.id
  }
  // the workflow just before the latest change and just after, so the tool card can say what it did to time and cost
  let last: { before: Workflow; after: Workflow } | null = null
  const edit = (edits: WorkflowEdit[]): ReturnType<typeof editWorkflow> => {
    const before = load()
    const r = editWorkflow(workflowId, edits, 'role')
    last = { before, after: r.workflow }
    return r
  }
  const done = (title: string, ops: WorkflowOp[], extra: Record<string, unknown> = {}): { output: string; run?: { kind: 'workflow'; title: string; output: string } } => ({
    output: JSON.stringify({ ok: true, changes: ops.length, ...extra }),
    ...(ops.length ? { run: { kind: 'workflow' as const, title, output: last ? JSON.stringify(runSummary(workflowId, last.before, last.after, ops)) : workflowId } } : {})
  })
  const fail = (e: unknown): { output: string } => ({ output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) })
  const linkProps = {
    from: { type: 'string' },
    to: { type: 'string' },
    label: { type: 'string', description: 'e.g. "yes", "fix needed"; out of a decision: the situation for this way ("just testing")' },
    back: { type: 'boolean', description: 'A back-and-forth: goes back to an earlier step.' },
    tradeoff: { type: 'string', description: 'Out of a decision: what taking this way gives up.' }
  }
  const roles = stepRoles()
  const roleProp = { type: 'array', items: { type: 'string' }, description: `Who in Plotter works it, when it is clear: "you" (the user by hand)${roles.length ? ` or the user's roles: ${roles.map((r) => r.name).join(', ')}` : ''}; several work it together. Leave out for Plotter.` }
  const tipProp = { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, when: { type: 'string', description: 'The situation it is for.' }, source: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string' }, at: { type: 'number', description: 'Seconds into a video.' } }, required: ['url'] } }, required: ['text'] }, description: 'Ways to do it well (a tool, a trick), each for its situation, with where it was learned.' }
  const doneProp = { type: 'string', description: 'What shows it is done: a result that can be checked ("Post drafted, under 100 words, the benefit stated"), not an activity.' }
  const proofProp = { type: 'string', enum: PROOF_KINDS.map((k) => k.kind), description: 'What proves it worked: decision (the user picks), text (the writing itself), picture (the picture itself), motion (an animation or interaction: frames cannot show it), tests (a real run of tests or a command), file (the file or link), user (only the user can judge).' }
  const yoursProp = { type: 'boolean', description: 'The user gives the final word after the Overseer passes it: for key results (a main asset, the hero animation), not routine ones.' }
  const proofOf = (v: unknown): ProofKind | undefined => PROOF_KINDS.find((k) => k.kind === v)?.kind
  const linkOf = (l: Record<string, unknown>, from: string, to: string): WorkflowEdge => ({ id: '', from, to, ...(str(l['label']) ? { label: str(l['label'], 60) } : {}), ...(l['back'] ? { loop: true } : {}), ...(str(l['tradeoff']) ? { tradeoff: str(l['tradeoff'], 160) } : {}) })
  return [
    {
      name: 'draw_steps',
      description: 'Add steps to the workflow diagram, with their links, in one go (the user sees them drawn). Refer to steps made in this call by their key, and to existing steps by id.',
      parameters: {
        type: 'object',
        properties: {
          ...copyArg,
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string', description: 'A name for this step within this call (e.g. "a"), to link to it.' },
                label: { type: 'string', description: '2 to 5 words.' },
                kind: { type: 'string', enum: NODE_KINDS.map((k) => k.kind), description: 'manual: done by hand or physically (paper, scan, post).' },
                who: { type: 'string' },
                tool: { type: 'string' },
                note: { type: 'string' },
                roles: roleProp,
                tips: tipProp,
                done_when: doneProp,
                proof: proofProp,
                yours: yoursProp,
                after: { type: 'array', items: { type: 'string' }, description: 'The steps it follows (ids, or keys from this call).' },
                after_label: { type: 'string', description: 'Label on the link from the step(s) it follows (e.g. "yes").' }
              },
              required: ['label']
            }
          },
          links: { type: 'array', items: { type: 'object', properties: linkProps, required: ['from', 'to'] }, description: 'Extra links, e.g. a back-and-forth.' }
        },
        required: ['steps']
      },
      label: () => 'Drawing the workflow…',
      run: async (args) => {
        try {
          const wf = load()
          const copyId = copyFor(wf, args)
          const steps = Array.isArray(args['steps']) ? (args['steps'] as Record<string, unknown>[]) : []
          const keys = new Map<string, string>()
          const edits: WorkflowEdit[] = []
          let seq = wf.seq
          for (const s of steps.slice(0, 40)) {
            const id = `s${++seq}`
            if (str(s['key'])) keys.set(str(s['key']), id)
            const node: WorkflowNode = { id, label: str(s['label'], 80) || 'Step', kind: kindOf(s['kind']), ...(str(s['who']) ? { who: str(s['who'], 80) } : {}), ...(str(s['tool']) ? { tool: str(s['tool'], 80) } : {}), ...(str(s['note']) ? { note: str(s['note'], 600) } : {}) }
            const rs = rolesFrom(s['roles'], roles)
            if (rs?.length) node.roles = rs
            const ts = tipsFrom(s['tips'])
            if (ts?.length) node.tips = ts
            if (str(s['done_when'])) node.doneWhen = str(s['done_when'], 300)
            const pk = proofOf(s['proof'])
            if (pk) node.proof = pk
            if (s['yours'] === true) node.rule = { signOff: 'after' }
            edits.push({ op: 'add', copyId, node })
          }
          const ref = (x: unknown): string => keys.get(str(x)) ?? str(x)
          steps.slice(0, 40).forEach((s, i) => {
            const to = (edits[i] as { node: WorkflowNode }).node.id
            for (const from of Array.isArray(s['after']) ? (s['after'] as unknown[]) : []) edits.push({ op: 'connect', copyId, edge: { id: '', from: ref(from), to, ...(str(s['after_label']) ? { label: str(s['after_label'], 60) } : {}) } })
          })
          for (const l of Array.isArray(args['links']) ? (args['links'] as Record<string, unknown>[]) : []) edits.push({ op: 'connect', copyId, edge: linkOf(l, ref(l['from']), ref(l['to'])) })
          // the store moves its counter past the ids taken here
          const r = edit(edits)
          const made = Object.fromEntries([...keys.entries()])
          const ids = edits.filter((e): e is Extract<WorkflowEdit, { op: 'add' }> => e.op === 'add').map((e) => `${e.node.id} ${e.node.label}`)
          return done(`Drew ${ids.length} step${ids.length === 1 ? '' : 's'}`, r.ops, { steps: ids, keys: made, skipped: edits.length - r.ops.length })
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'change_steps',
      description: 'Change steps: name, kind, who, tool, note, done_when (empty string clears it), proof, yours, roles and tips (each replaces the list; empty list clears it).',
      parameters: {
        type: 'object',
        properties: { ...copyArg, changes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, kind: { type: 'string', enum: NODE_KINDS.map((k) => k.kind) }, who: { type: 'string' }, tool: { type: 'string' }, note: { type: 'string' }, done_when: doneProp, proof: proofProp, yours: yoursProp, roles: roleProp, tips: tipProp }, required: ['id'] } } },
        required: ['changes']
      },
      label: () => 'Changing the workflow…',
      run: async (args) => {
        try {
          const wf = load()
          const copyId = copyFor(wf, args)
          const edits: WorkflowEdit[] = (Array.isArray(args['changes']) ? (args['changes'] as Record<string, unknown>[]) : []).map((c) => {
            const patch: Partial<WorkflowNode> = {}
            if (typeof c['label'] === 'string' && c['label'].trim()) patch.label = str(c['label'], 80)
            if (c['kind']) patch.kind = kindOf(c['kind'])
            for (const k of ['who', 'tool', 'note'] as const) if (typeof c[k] === 'string') (patch as Record<string, unknown>)[k] = str(c[k], k === 'note' ? 600 : 80)
            if (typeof c['done_when'] === 'string') patch.doneWhen = str(c['done_when'], 300)
            const pk = proofOf(c['proof'])
            if (pk) patch.proof = pk
            // null clears it (an update drops null fields)
            if (typeof c['yours'] === 'boolean') patch.rule = c['yours'] ? { signOff: 'after' } : (null as unknown as undefined)
            const rs = rolesFrom(c['roles'], roles)
            if (rs) patch.roles = rs
            const ts = tipsFrom(c['tips'])
            if (ts) patch.tips = ts
            return { op: 'update', copyId, nodeId: str(c['id']), patch }
          })
          const r = edit(edits)
          return done(`Changed ${r.ops.length} step${r.ops.length === 1 ? '' : 's'}`, r.ops)
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'remove_steps',
      description: 'Remove steps (and their links).',
      parameters: { type: 'object', properties: { ...copyArg, ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] },
      label: () => 'Changing the workflow…',
      run: async (args) => {
        try {
          const wf = load()
          const copyId = copyFor(wf, args)
          const r = edit((Array.isArray(args['ids']) ? (args['ids'] as unknown[]) : []).map((id) => ({ op: 'remove', copyId, nodeId: str(id) })))
          return done(`Removed ${r.ops.length} step${r.ops.length === 1 ? '' : 's'}`, r.ops)
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'link_steps',
      description: 'Add links between steps, or remove them; change a link\'s situation or trade-off by adding it again.',
      parameters: {
        type: 'object',
        properties: { ...copyArg, add: { type: 'array', items: { type: 'object', properties: linkProps, required: ['from', 'to'] } }, remove: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] } } }
      },
      label: () => 'Linking steps…',
      run: async (args) => {
        try {
          const wf = load()
          const copyId = copyFor(wf, args)
          const c = copyOf(wf, copyId)!
          const edits: WorkflowEdit[] = []
          for (const l of Array.isArray(args['remove']) ? (args['remove'] as Record<string, unknown>[]) : []) {
            const e = c.edges.find((x) => x.from === str(l['from']) && x.to === str(l['to']))
            if (e) edits.push({ op: 'disconnect', copyId, edgeId: e.id })
          }
          for (const l of Array.isArray(args['add']) ? (args['add'] as Record<string, unknown>[]) : []) {
            const was = c.edges.find((x) => x.from === str(l['from']) && x.to === str(l['to']))
            const e = linkOf(l, str(l['from']), str(l['to']))
            if (was) edits.push({ op: 'edge', copyId, edgeId: was.id, patch: { ...(e.label ? { label: e.label } : {}), ...(e.tradeoff ? { tradeoff: e.tradeoff } : {}), ...(e.loop ? { loop: true } : {}) } })
            else edits.push({ op: 'connect', copyId, edge: e })
          }
          const r = edit(edits)
          return done('Linked steps', r.ops)
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'measure',
      description: "Set about how long each step takes (minutes, one time), what it costs (in US dollars unless the user uses another currency), its quality (1 poor to 5 excellent, and why), and how many times it repeats (a back-and-forth). Leave out what you do not know. A cost you looked up on the web: give cost_source (the page's title and link). Numbers the user told you: from_user true. Numbers marked (yours) in the diagram are the user's: they are kept, whatever you send.",
      parameters: {
        type: 'object',
        properties: {
          ...copyArg,
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                minutes: { type: 'number' },
                cost: { type: 'number' },
                quality: { type: 'number' },
                quality_why: { type: 'string' },
                repeats: { type: 'number' },
                cost_source: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string' } }, required: ['url'], description: 'Where the cost was found on the web.' },
                from_user: { type: 'boolean', description: 'These numbers are what the user told you.' }
              },
              required: ['id']
            }
          }
        },
        required: ['steps']
      },
      label: () => 'Measuring the steps…',
      run: async (args) => {
        try {
          const wf = load()
          const copyId = copyFor(wf, args)
          const c = copyOf(wf, copyId)!
          const edits: WorkflowEdit[] = []
          const kept: string[] = []
          for (const s of Array.isArray(args['steps']) ? (args['steps'] as Record<string, unknown>[]) : []) {
            const n = c.nodes.find((x) => x.id === str(s['id']))
            if (!n) continue
            const q = num(s['quality'])
            const told = s['from_user'] === true
            const src = s['cost_source'] && typeof s['cost_source'] === 'object' ? (s['cost_source'] as Record<string, unknown>) : null
            const url = src && /^https?:\/\//i.test(str(src['url'], 500)) ? str(src['url'], 500) : ''
            const m: WorkflowMeasures = { ...n.measures, from: { ...(n.measures?.from ?? {}) }, sources: [...(n.measures?.sources ?? [])] }
            const given: Partial<Record<MeasureField, number>> = {
              ...(num(s['minutes']) !== undefined ? { minutes: Math.max(0, num(s['minutes'])!) } : {}),
              ...(num(s['cost']) !== undefined ? { cost: Math.max(0, num(s['cost'])!) } : {}),
              ...(q !== undefined ? { quality: Math.min(5, Math.max(1, Math.round(q))) } : {}),
              ...(num(s['repeats']) !== undefined ? { repeats: Math.max(1, Math.round(num(s['repeats'])!)) } : {})
            }
            for (const f of MEASURE_FIELDS) {
              const v = given[f]
              if (v === undefined) continue
              // the user's own numbers stay, unless they are what the user just told the mapper
              if (fromOf(n.measures, f) === 'yours' && !told) {
                if (v !== n.measures?.[f]) kept.push(`${n.id} ${FIELD_NAME[f]}`)
                continue
              }
              m[f] = v
              m.from![f] = told ? 'yours' : f === 'cost' && url ? 'web' : 'estimate'
              m.sources = m.sources!.filter((x) => x.field !== f)
              if (m.from![f] === 'web') m.sources.push({ field: f, title: str(src!['title'], 120) || url, url })
            }
            if (str(s['quality_why']) && (fromOf(n.measures, 'quality') !== 'yours' || told)) m.qualityWhy = str(s['quality_why'], 200)
            if (!m.sources!.length) delete m.sources
            edits.push({ op: 'update', copyId, nodeId: n.id, patch: { measures: m } })
          }
          const r = edit(edits)
          const t = totals(copyOf(r.workflow, copyId)!)
          return done(`Measured ${r.ops.length} step${r.ops.length === 1 ? '' : 's'}`, r.ops, { totals: t, ...(kept.length ? { kept_user_numbers: kept } : {}) })
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'add_ideas',
      description: 'Attach ideas for doing a step faster, cheaper or better to that step: an app or AI tool (with its link), software, something to buy, another way of working, merging steps, or a different path. When an idea also changes other steps (makes a later one unnecessary, folds one into this step, or makes one quicker or cheaper), list them in affects.',
      parameters: {
        type: 'object',
        properties: {
          ...copyArg,
          ideas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                step: { type: 'string', description: 'The step id.' },
                kind: { type: 'string', enum: Object.keys(IDEA_KINDS) },
                name: { type: 'string' },
                why: { type: 'string', description: 'One line: what it does for this step.' },
                link: { type: 'string' },
                minutes: { type: 'number', description: 'About how long the step would take with it.' },
                cost: { type: 'number', description: 'About what the step would cost with it.' },
                quality: { type: 'number', description: 'The quality it would give (1–5).' },
                affects: {
                  type: 'array',
                  description: 'Other steps it changes.',
                  items: {
                    type: 'object',
                    properties: {
                      step: { type: 'string', description: 'The step id.' },
                      change: { type: 'string', enum: ['remove', 'merge', 'numbers'], description: 'remove: no longer needed; merge: folded into this step; numbers: new time, cost or quality.' },
                      note: { type: 'string', description: 'A few words: why.' },
                      minutes: { type: 'number' },
                      cost: { type: 'number' },
                      quality: { type: 'number' }
                    },
                    required: ['step', 'change']
                  }
                }
              },
              required: ['step', 'kind', 'name', 'why']
            }
          }
        },
        required: ['ideas']
      },
      label: () => 'Adding ideas…',
      run: async (args) => {
        try {
          const wf = load()
          const copyId = copyFor(wf, args)
          const c = copyOf(wf, copyId)!
          const byStep = new Map<string, WorkflowIdea[]>()
          for (const i of Array.isArray(args['ideas']) ? (args['ideas'] as Record<string, unknown>[]) : []) {
            const n = c.nodes.find((x) => x.id === str(i['step']))
            if (!n) continue
            const effect = { ...(num(i['minutes']) !== undefined ? { minutes: num(i['minutes']) } : {}), ...(num(i['cost']) !== undefined ? { cost: num(i['cost']) } : {}), ...(num(i['quality']) !== undefined ? { quality: num(i['quality']) } : {}) }
            // the other steps it changes (only steps of this copy, never its own)
            const affects: IdeaAffect[] = (Array.isArray(i['affects']) ? (i['affects'] as Record<string, unknown>[]) : [])
              .filter((a) => c.nodes.some((x) => x.id === str(a['step'])) && str(a['step']) !== n.id)
              .slice(0, 8)
              .map((a) => {
                const ae = { ...(num(a['minutes']) !== undefined ? { minutes: num(a['minutes']) } : {}), ...(num(a['cost']) !== undefined ? { cost: num(a['cost']) } : {}), ...(num(a['quality']) !== undefined ? { quality: num(a['quality']) } : {}) }
                const change = (['remove', 'merge', 'numbers'].includes(str(a['change'])) ? str(a['change']) : 'numbers') as AffectChange
                return { step: str(a['step']), change, ...(str(a['note']) ? { note: str(a['note'], 120) } : {}), ...(Object.keys(ae).length ? { effect: ae } : {}) }
              })
            const idea: WorkflowIdea = { id: '', kind: (Object.keys(IDEA_KINDS).includes(String(i['kind'])) ? i['kind'] : 'process') as WorkflowIdeaKind, name: str(i['name'], 80), why: str(i['why'], 300), ...(/^https?:\/\//.test(str(i['link'])) ? { link: str(i['link'], 300) } : {}), ...(Object.keys(effect).length ? { effect } : {}), ...(affects.length ? { affects } : {}) }
            byStep.set(n.id, [...(byStep.get(n.id) ?? n.ideas ?? []), idea])
          }
          const r = edit([...byStep.entries()].map(([nodeId, ideas]) => ({ op: 'update', copyId, nodeId, patch: { ideas } })))
          return done(`Added ideas to ${r.ops.length} step${r.ops.length === 1 ? '' : 's'}`, r.ops)
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'make_copy',
      description: 'Make a copy of the workflow to change into a plan to try (or an empty one for the common way). It opens in the panel, and your next changes go to it.',
      parameters: { type: 'object', properties: { name: { type: 'string', description: 'e.g. "Common way", "Plan A: no scanning"' }, about: { type: 'string' }, from: { type: 'string', description: 'The copy to start from (leave out for the one open now; "none" for an empty one).' } }, required: ['name'] },
      label: () => 'Making a copy…',
      run: async (args) => {
        try {
          const wf = load()
          const from = str(args['from']) === 'none' ? undefined : copyFor(wf, { copy: args['from'] })
          const r = edit([{ op: 'copy', copyId: '', name: str(args['name'], 60) || 'Plan', ...(str(args['about']) ? { about: str(args['about'], 400) } : {}), ...(from ? { from } : {}) }])
          const made = r.ops[0]
          if (made && made.op === 'copy') active = made.copyId
          return done(`Made the copy “${str(args['name'], 60)}”`, r.ops, { copy: active })
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'read_steps',
      description: 'Read steps in full (notes, measures, ideas) when you need their details. Leave out ids for the whole copy.',
      parameters: { type: 'object', properties: { ...copyArg, ids: { type: 'array', items: { type: 'string' } } } },
      label: () => 'Reading the workflow…',
      run: async (args) => {
        try {
          const wf = load()
          const c = copyOf(wf, copyFor(wf, args))!
          const ids = Array.isArray(args['ids']) ? (args['ids'] as unknown[]).map(String) : []
          if (!ids.length) return { output: `${compactCopy(c)}\n${JSON.stringify(c.nodes.filter((n) => n.note || n.ideas?.length || n.measures?.qualityWhy).map((n) => ({ id: n.id, note: n.note, why: n.measures?.qualityWhy, ideas: n.ideas })))}`.slice(0, 12000) }
          return { output: JSON.stringify({ copy: c.id, steps: c.nodes.filter((n) => ids.includes(n.id)), links: c.edges.filter((e) => ids.includes(e.from) || ids.includes(e.to)) }).slice(0, 12000) }
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'set_goal',
      description: 'Name the workflow, say its goal (what is being made, the end result) and its type of work (area).',
      parameters: { type: 'object', properties: { title: { type: 'string' }, goal: { type: 'string' }, area: { type: 'string', description: 'The type of work it is a tree for, in 1 to 3 words ("Mobile game", "App launch"): reuse a type the user already has.' } } },
      label: () => 'Naming the workflow…',
      run: async (args) => {
        try {
          const area = str(args['area'], 60)
          const r = edit([{ op: 'goal', ...(str(args['title']) ? { title: str(args['title'], 120) } : {}), ...(typeof args['goal'] === 'string' ? { goal: str(args['goal'], 600) } : {}), ...(area ? { area } : {}) }])
          // a type not in use yet: the ones that are, so a near one can be reused instead
          const areas = area ? areasInUse(workflowId) : []
          return { output: JSON.stringify({ ok: true, changes: r.ops.length, ...(area && areas.length && !areas.some((a) => a.toLowerCase() === area.toLowerCase()) ? { types_in_use: areas } : {}) }) }
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'use_tree',
      description: "Work on one of the user's trees (listed in Your trees) instead of this new, empty workflow, on the user's yes: this one is removed, the diagram shows the tree, and your tools work on it. Returns the tree.",
      parameters: { type: 'object', properties: { tree: { type: 'string', description: "The tree's id or its title." } }, required: ['tree'] },
      label: () => 'Opening the tree…',
      run: async (args) => {
        try {
          const from = load()
          if (!isBlank(from)) throw new Error('This workflow has steps already: only a new, empty one is swapped for a tree.')
          const to = findTree(from, str(args['tree'], 160))
          // not found: the trees, so it can pick again in this reply (the list went only with the first reply)
          if (!to) return { output: JSON.stringify({ error: `No tree "${str(args['tree'], 160)}". The user's trees:\n${treesBeside(from).slice(0, TREES_MAX).map(treeLine).join('\n')}` }) }
          removeWorkflow(from.id)
          workflowId = to.id
          active = to.copies[0]?.id
          return { output: compactWorkflow(to), run: { kind: 'workflow', title: `Working on “${to.title}”`, output: to.id, switch: { from: from.id, to: to.id } } }
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'read_tree',
      description: "Read another of the user's trees (to combine it into this one), by its id or title.",
      parameters: { type: 'object', properties: { tree: { type: 'string' } }, required: ['tree'] },
      label: () => 'Reading the other tree…',
      run: async (args) => {
        try {
          const other = findTree(load(), str(args['tree'], 160))
          if (!other) return { output: JSON.stringify({ error: `No tree "${str(args['tree'], 160)}". The user's trees:\n${treesBeside(load()).slice(0, TREES_MAX).map(treeLine).join('\n')}` }) }
          return { output: compactWorkflow(other).slice(0, 12000) }
        } catch (e) {
          return fail(e)
        }
      }
    },
    {
      name: 'retire_tree',
      description: "Delete another of the user's trees once it was combined into this one: only when the user says to delete it, in this chat.",
      parameters: { type: 'object', properties: { tree: { type: 'string' } }, required: ['tree'] },
      label: () => 'Deleting the other tree…',
      run: async (args) => {
        try {
          const other = findTree(load(), str(args['tree'], 160))
          if (!other) throw new Error(`No tree "${str(args['tree'], 160)}".`)
          removeWorkflow(other.id)
          return { output: JSON.stringify({ ok: true, deleted: other.title }), run: { kind: 'workflow', title: `Deleted “${other.title}”`, output: workflowId } }
        } catch (e) {
          return fail(e)
        }
      }
    }
  ]
}

/** A workflow with nothing drawn yet (Start and End at most) and never followed: a new map. */
const isBlank = (wf: Workflow): boolean => !wf.runs?.length && wf.copies.every((c) => c.nodes.every((n) => n.kind === 'start' || n.kind === 'end'))

/** The user's trees beside this workflow (the same company), newest first. */
const treesBeside = (wf: Workflow): Workflow[] => all().filter((w) => w.id !== wf.id && !isBlank(w) && (w.companyId ?? '') === (wf.companyId ?? ''))

/** The types of work the user's trees are for. */
function areasInUse(workflowId: string): string[] {
  const wf = getWorkflow(workflowId)
  return wf ? [...new Set(treesBeside(wf).map((w) => w.area).filter((a): a is string => !!a))] : []
}

/** A tree named by its id or its title (exactly, else the one title that contains it). */
function findTree(from: Workflow, want: string): Workflow | undefined {
  const trees = treesBeside(from)
  const w = want.trim().replace(/^["“]|["”]$/g, '').toLowerCase()
  if (!w) return undefined
  const hit = trees.find((t) => t.id.toLowerCase() === w || t.title.toLowerCase() === w)
  if (hit) return hit
  const some = trees.filter((t) => t.title.toLowerCase().includes(w))
  return some.length === 1 ? some[0] : undefined
}

/** One tree in a line, as the mapper reads it. */
const treeLine = (w: Workflow): string => `${w.id} "${w.title}"${w.area ? ` · ${w.area}` : ''}${w.routes?.length ? ` · ${w.routes.length} route${w.routes.length > 1 ? 's' : ''}` : ''}${w.goal ? ` · ${w.goal.slice(0, 100)}` : ''}`

/** At most this many trees are listed to the mapper. */
export const TREES_MAX = 30

/**
 * The user's trees for the mapper's first reply on a new, empty workflow (one line each, newest first, capped), so a
 * tree that covers the ask is offered before a new one is drawn. Nothing once anything is drawn.
 */
export function treesNote(workflowId: string): string {
  const wf = getWorkflow(workflowId)
  if (!wf || !isBlank(wf)) return ''
  const trees = treesBeside(wf)
  if (!trees.length) return ''
  const areas = [...new Set(trees.map((w) => w.area).filter(Boolean))]
  return `Your trees (the user's workflows, newest first${trees.length > TREES_MAX ? `; ${TREES_MAX} of ${trees.length}` : ''}). If one covers what they ask for, name it and ask: follow a route of it, add a branch to it (use_tree, then draw), or start a new tree. Ask before drawing anything.
${trees.slice(0, TREES_MAX).map(treeLine).join('\n')}${areas.length ? `\nTypes of work in use (reuse one with set_goal): ${areas.join(', ')}` : ''}`
}

/** How ChatGPT offers the mapper: one block at the end of a reply that Plotter reads and hides, shown as a button. */
export const GUEST_OFFER = `Plotter has a role the user can bring into this chat: Workflow mapper, which draws how something gets made as a live workflow diagram (manual and physical steps too), measures each step's time, cost and quality, finds apps, tools and other ways to improve it, and plans versions to try and compare. When the user wants to work out how to make or do something step by step, how it is usually done, what a process costs or takes, or how to make a process faster, cheaper or better, end your reply with a block Plotter reads and hides (it shows the user a button to bring it in; it reads this whole chat, and the user can switch back to you at any time), as the very last thing:
\`\`\`guest-offer
{"guest": "workflow", "why": "<one short line, in the user's language: what it would do here>"}
\`\`\`
At most once in a chat unless the user's goal changes; never when they just want an answer.`

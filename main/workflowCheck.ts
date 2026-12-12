import { app } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { StepChange, WorkflowCheck, StepTip, Workflow, WorkflowEdit, WorkflowNode } from '../shared/workflow'
import { writeAtomic } from './files'
import { oneJson } from './openai'
import { allWorkflows, editWorkflow, getWorkflow, isBuildPlan } from './workflow'

/**
 * The workflow check: one ChatGPT call, only when the user asks, over every workflow the AIs look up, suggesting steps
 * to merge (two looked up together, a round fewer) or split (tips for separate cases, so a look-up hands over less).
 * Nothing changes until the user applies a change; each is kept with the workflow's version and dropped once it moves.
 */

/** At most this many workflows go into one check, the newest first, and this many changes come back for each. */
export const CHECK_WORKFLOWS_MAX = 20
const PER_WORKFLOW = 3
const TIP_CHARS = 300

const file = (): string => join(app.getPath('userData'), 'workflow-check.json')

/** The workflows a check covers: those with steps, not a coding AI's build plans, newest first. */
export function checked(wfs: Workflow[]): Workflow[] {
  return wfs
    .filter((w) => !isBuildPlan(w) && w.copies[0]?.nodes.some((n) => n.kind === 'step'))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, CHECK_WORKFLOWS_MAX)
}

const one = (s: string | undefined, max: number): string => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

/** A workflow as the check reads it: each step with where it leads, its tool, done-when and numbered tips. */
export function outline(wf: Workflow): string {
  const c = wf.copies[0]!
  const lines = [`## ${wf.id} ${wf.title}${wf.area ? ` (${wf.area})` : ''}`]
  for (const n of c.nodes) {
    const to = c.edges.filter((e) => e.from === n.id && !e.crossed).map((e) => `${e.to}${e.loop ? ' (back)' : ''}${e.label ? ` (${one(e.label, 30)})` : ''}`)
    const head = `${n.id} ${n.kind === 'step' ? '' : `${n.kind}: `}${n.label}${n.tool ? ` [tool ${n.tool}]` : ''}${to.length ? ` → ${to.join(', ')}` : ''}`
    lines.push(head)
    if (n.kind !== 'step') continue
    if (n.doneWhen) lines.push(`  done: ${one(n.doneWhen, 200)}`)
    ;(n.tips ?? []).forEach((t, i) => lines.push(`  ${i + 1}. ${one(t.text, TIP_CHARS)}${t.when ? ` (when: ${one(t.when, 80)})` : ''}`))
  }
  return lines.join('\n')
}

export const CHECK_GUIDE = `You tidy a user's workflows so the AIs that look them up spend fewer tokens. An AI opens one step at a time (its done-when, its tips, the next step's name); each look-up is a round that resends the whole conversation, and a step's tips all come with it.
Suggest:
- merge: two steps in a row (the first leads only to the second) done in one go, so looking up one nearly always means the other. The merged step keeps both steps' tips.
- split: a step whose tips cover separate parts of its job, so a look-up hands over only the part that matters. Give every tip to one part, by number.
Only clear gains; none is a good answer. At most ${PER_WORKFLOW} per workflow. Never merge steps with different tools, a start, end or decision. Names: a few plain words, like the user's. why: one short line for the user.
Answer JSON only: {"changes":[{"workflow":"<id>","kind":"merge","steps":["<id>","<id>"],"label":"...","doneWhen":"...","why":"..."},{"workflow":"<id>","kind":"split","step":"<id>","parts":[{"label":"...","doneWhen":"...","tips":[1,2]}],"why":"..."}]}`

const stepIn = (wf: Workflow, id: unknown): WorkflowNode | undefined => wf.copies[0]?.nodes.find((n) => n.id === String(id ?? '') && n.kind === 'step')

/** One suggested change, kept only if it can be applied as said (two steps in a row with nothing else between; every tip in one part). */
export function validChange(wf: Workflow, raw: Record<string, unknown>, id: string): StepChange | null {
  const c = wf.copies[0]!
  const why = one(String(raw['why'] ?? ''), 200)
  const base = { id, workflowId: wf.id, workflowTitle: wf.title, version: wf.version, why }
  if (raw['kind'] === 'merge') {
    const ids = Array.isArray(raw['steps']) ? (raw['steps'] as unknown[]) : []
    const a = stepIn(wf, ids[0]), b = stepIn(wf, ids[1])
    if (!a || !b || a.id === b.id) return null
    const out = c.edges.filter((e) => e.from === a.id && !e.crossed), into = c.edges.filter((e) => e.to === b.id && !e.crossed)
    if (out.length !== 1 || out[0]!.to !== b.id || into.length !== 1) return null
    if ((a.tool && b.tool && a.tool !== b.tool) || (a.who ?? '') !== (b.who ?? '')) return null
    const label = one(String(raw['label'] ?? ''), 80)
    if (!label) return null
    const tips = [...(a.tips ?? []), ...(b.tips ?? [])].map((_, i) => i + 1)
    const doneWhen = one(String(raw['doneWhen'] ?? ''), 300)
    return { ...base, kind: 'merge', steps: [a, b].map((s) => ({ id: s.id, label: s.label })), into: [{ label, ...(doneWhen ? { doneWhen } : {}), tips }] }
  }
  if (raw['kind'] === 'split') {
    const s = stepIn(wf, raw['step'])
    const n = s?.tips?.length ?? 0
    const parts = Array.isArray(raw['parts']) ? (raw['parts'] as Record<string, unknown>[]).slice(0, 3) : []
    if (!s || n < 2 || parts.length < 2) return null
    const seen = new Set<number>()
    const into = parts.map((p) => {
      const tips: number[] = []
      for (const t of (Array.isArray(p['tips']) ? (p['tips'] as unknown[]) : []).map(Number))
        if (Number.isInteger(t) && t >= 1 && t <= n && !seen.has(t)) {
          seen.add(t)
          tips.push(t)
        }
      const doneWhen = one(String(p['doneWhen'] ?? ''), 300)
      return { label: one(String(p['label'] ?? ''), 80), ...(doneWhen ? { doneWhen } : {}), tips }
    })
    // a tip left out stays with the first part; a part with no name or no tips makes no sense
    for (let t = 1; t <= n; t++) if (!seen.has(t)) into[0]!.tips.push(t)
    if (into.some((p) => !p.label || !p.tips.length)) return null
    return { ...base, kind: 'split', steps: [{ id: s.id, label: s.label }], into }
  }
  return null
}

/** The edits that make a change: merge folds the second step into the first; split makes the step the first part and adds the rest after it. */
export function changeEdits(wf: Workflow, ch: StepChange): WorkflowEdit[] {
  const c = wf.copies[0]!
  const copyId = c.id
  const nodes = ch.steps.map((s) => c.nodes.find((n) => n.id === s.id))
  if (nodes.some((n) => !n)) throw new Error('A step it changes is gone.')
  const old: StepTip[] = nodes.flatMap((n) => n!.tips ?? [])
  const tipsOf = (nums: number[]): StepTip[] => nums.map((t) => old[t - 1]).filter((t): t is StepTip => !!t)
  const plain = (p: StepChange['into'][number]): Partial<WorkflowNode> => ({ label: p.label, doneWhen: p.doneWhen ?? '', tips: tipsOf(p.tips) })
  if (ch.kind === 'merge') {
    const [a, b] = nodes as WorkflowNode[]
    const edges = c.edges.filter((e) => e.from === b!.id)
    return [
      { op: 'update', copyId, nodeId: a!.id, patch: { ...plain(ch.into[0]!), ...(!a!.tool && b!.tool ? { tool: b!.tool } : {}) } },
      ...edges.map((e): WorkflowEdit => ({ op: 'connect', copyId, edge: { ...e, id: '', from: a!.id } })),
      { op: 'remove', copyId, nodeId: b!.id }
    ]
  }
  const s = nodes[0]!
  const ids = ch.into.slice(1).map((_, i) => `s${wf.seq + 1 + i}`)
  const chain = [s.id, ...ids]
  const out = c.edges.filter((e) => e.from === s.id)
  return [
    { op: 'update', copyId, nodeId: s.id, patch: plain(ch.into[0]!) },
    ...ch.into.slice(1).map((p, i): WorkflowEdit => ({ op: 'add', copyId, node: { id: ids[i]!, kind: 'step', ...plain(p), ...(s.who ? { who: s.who } : {}), ...(s.roles ? { roles: s.roles } : {}) } as WorkflowNode })),
    ...out.flatMap((e): WorkflowEdit[] => [{ op: 'disconnect', copyId, edgeId: e.id }, { op: 'connect', copyId, edge: { ...e, id: '', from: chain.at(-1)! } }]),
    ...chain.slice(1).map((to, i): WorkflowEdit => ({ op: 'connect', copyId, edge: { id: '', from: chain[i]!, to } }))
  ]
}

function read(): WorkflowCheck | null {
  try {
    return existsSync(file()) ? (JSON.parse(readFileSync(file(), 'utf8')) as WorkflowCheck) : null
  } catch {
    return null
  }
}
const save = (c: WorkflowCheck): void => writeAtomic(file(), JSON.stringify(c))

/** The last check, with only the changes whose workflow has not changed since. */
export function stepCheck(): WorkflowCheck | null {
  const c = read()
  if (!c) return null
  const changes = c.changes.filter((ch) => getWorkflow(ch.workflowId)?.version === ch.version)
  if (changes.length !== c.changes.length) save({ ...c, changes })
  return { ...c, changes }
}

/** Checks every workflow at once (one call) and keeps what it suggests. */
export async function runStepCheck(): Promise<WorkflowCheck> {
  const wfs = checked(allWorkflows())
  if (!wfs.length) throw new Error('No workflows with steps to check.')
  const j = await oneJson(CHECK_GUIDE, wfs.map(outline).join('\n\n'), 'workflow-check', false, { effort: 'medium' })
  const byId = new Map(wfs.map((w) => [w.id, w]))
  const count = new Map<string, number>()
  const at = Date.now()
  const changes: StepChange[] = []
  for (const raw of Array.isArray(j['changes']) ? (j['changes'] as Record<string, unknown>[]) : []) {
    const wf = byId.get(String(raw['workflow'] ?? ''))
    if (!wf || (count.get(wf.id) ?? 0) >= PER_WORKFLOW) continue
    const ch = validChange(wf, raw, `${at.toString(36)}-${changes.length}`)
    // a step already changed by an earlier suggestion is left alone
    if (!ch || changes.some((x) => x.workflowId === wf.id && x.steps.some((s) => ch.steps.some((t) => t.id === s.id)))) continue
    changes.push(ch)
    count.set(wf.id, (count.get(wf.id) ?? 0) + 1)
  }
  const out = { at, workflows: wfs.length, changes }
  save(out)
  return out
}

/** The user's yes: makes the change (one undoable edit) and drops it, and any other for that workflow made for the old version. */
export function applyStepChange(id: string): WorkflowCheck | null {
  const c = stepCheck()
  const ch = c?.changes.find((x) => x.id === id)
  if (!c || !ch) throw new Error('That suggestion is gone: the workflow changed since the check.')
  const wf = getWorkflow(ch.workflowId)
  if (!wf || wf.version !== ch.version) throw new Error('That workflow changed since the check.')
  editWorkflow(wf.id, changeEdits(wf, ch), 'user')
  return stepCheck()
}

/** The user's no: drops the change. */
export function dismissStepChange(id: string): WorkflowCheck | null {
  const c = stepCheck()
  if (!c) return null
  const next = { ...c, changes: c.changes.filter((x) => x.id !== id) }
  save(next)
  return next
}

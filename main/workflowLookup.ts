import type { StepTip, Workflow, WorkflowNode } from '../shared/workflow'
import type { LocalTool } from './openai'
import { allWorkflows, editWorkflow, getWorkflow, isBuildPlan } from './workflow'

/**
 * The user's workflows as a planner a team looks at when it needs to: never sent with every call, only one line saying
 * they exist; a model opens one when a job starts, a step is done or something goes wrong, and gets only that part (the
 * steps, or one step with its tips and what comes next). A mistake the user points out goes back in as a tip on its step.
 */

/** At most this many workflows are listed, and this many types of work named in the one line. */
export const LOOKUP_LIST_MAX = 20
const AREAS_MAX = 8

/** Workflows for kinds of work (not a coding AI's build plans, which belong to one project). */
const kept = (wfs: Workflow[]): Workflow[] => wfs.filter((w) => !isBuildPlan(w) && w.copies[0]?.nodes.some((n) => n.kind === 'step'))

const words = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2)

/** Steps in order: from the start along the first way out of each, then any left over. */
function stepsOf(wf: Workflow): WorkflowNode[] {
  const c = wf.copies[0]
  if (!c) return []
  const out: WorkflowNode[] = []
  const seen = new Set<string>()
  let at = c.nodes.find((n) => n.kind === 'start')
  while (at && !seen.has(at.id)) {
    seen.add(at.id)
    if (at.kind === 'step') out.push(at)
    const id = at.id
    const next = c.edges.find((e) => e.from === id && !e.loop && !e.crossed)
    at = next ? c.nodes.find((n) => n.id === next.to) : undefined
  }
  return [...out, ...c.nodes.filter((n) => n.kind === 'step' && !seen.has(n.id))]
}

/** The workflow a name or id means: its id, else the one whose title, type of work and goal share the most words. */
function pick(wfs: Workflow[], want: string): Workflow | undefined {
  const w = want.trim()
  if (!w) return undefined
  const byId = wfs.find((x) => x.id === w)
  if (byId) return byId
  const ask = words(w)
  let best: { wf: Workflow; n: number } | undefined
  for (const wf of wfs) {
    const has = new Set(words(`${wf.title} ${wf.area ?? ''} ${wf.goal}`))
    const n = ask.filter((x) => has.has(x)).length
    if (n && (!best || n > best.n)) best = { wf, n }
  }
  return best?.wf
}

function pickStep(steps: WorkflowNode[], want: string): WorkflowNode | undefined {
  const w = want.trim().toLowerCase()
  if (!w) return undefined
  const exact = steps.find((s) => s.id.toLowerCase() === w || s.label.toLowerCase() === w)
  if (exact) return exact
  const ask = words(w)
  let best: { s: WorkflowNode; n: number } | undefined
  for (const s of steps) {
    const has = new Set(words(`${s.label} ${s.doneWhen ?? ''}`))
    const n = ask.filter((x) => has.has(x)).length
    if (n && (!best || n > best.n)) best = { s, n }
  }
  return best?.s
}

const tipLine = (t: StepTip): string => `- ${t.text}${t.when ? ` (when: ${t.when})` : ''}`

/** How many workflows the user keeps and their types of work (capped), or null when there are none. */
function kinds(wfs: Workflow[]): { n: number; areas: string } | null {
  const list = kept(wfs)
  if (!list.length) return null
  const areas = [...new Set(list.map((w) => w.area).filter((a): a is string => !!a))].slice(0, AREAS_MAX)
  return { n: list.length, areas: areas.length ? ` (${areas.join(', ')})` : '' }
}

/** A coding AI's one line, once a session: that workflows exist and when to open one (nothing when there are none). */
export function workflowsLine(wfs: Workflow[] = allWorkflows()): string {
  const k = kinds(wfs)
  return k
    ? `The user keeps ${k.n} workflow${k.n > 1 ? 's' : ''} for kinds of work${k.areas}, with tips from past mistakes. Open the one that fits with workflow_lookup only when it helps: a job like one starts, a step is done (what next), or something goes wrong. A mistake the user points out goes into its step with workflow_tip at once.`
    : ''
}

/** A chat's capability line (it decides only whether to open them). */
export function workflowsBrief(wfs: Workflow[] = allWorkflows()): string {
  const k = kinds(wfs)
  return k ? `the user's workflows for kinds of work${k.areas}, with tips from past mistakes: when a job like one starts, a step is done or something goes wrong, and to add a mistake the user points out` : ''
}

export const WORKFLOW_LOOKUP = {
  name: 'workflow_lookup',
  description:
    "Open the user's workflows (their steps for a kind of work, with tips learned before). No workflow: the list. A workflow: its steps. A workflow and a step: that step's done-when and tips, and the next step.",
  parameters: {
    type: 'object',
    properties: {
      workflow: { type: 'string', description: 'Its id, or words of its title or type of work.' },
      step: { type: 'string', description: 'A step id, or words of its name.' }
    }
  }
}

export const WORKFLOW_TIP = {
  name: 'workflow_tip',
  description:
    'Add a lesson to a step of a workflow, so the next similar job meets it: above all a mistake the user pointed out. Say what to do, in one sentence, and when it applies.',
  parameters: {
    type: 'object',
    properties: {
      workflow: { type: 'string', description: 'Its id, or words of its title.' },
      step: { type: 'string', description: 'The step it belongs to: id or words of its name.' },
      text: { type: 'string', description: 'What to do next time.' },
      when: { type: 'string', description: 'The case it is for, if not every time.' },
      pointed_out: { type: 'boolean', description: 'The user pointed the mistake out.' }
    },
    required: ['workflow', 'step', 'text']
  }
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** What workflow_lookup answers. */
export function lookupText(args: Record<string, unknown>, wfs: Workflow[] = allWorkflows()): string {
  const list = kept(wfs)
  if (!list.length) return 'The user keeps no workflows yet.'
  const want = str(args['workflow'], 200)
  const wf = pick(list, want)
  if (!wf)
    return `${want ? `None matches "${want}". ` : ''}The user's workflows (newest first${list.length > LOOKUP_LIST_MAX ? `; ${LOOKUP_LIST_MAX} of ${list.length}` : ''}):
${list
  .slice(0, LOOKUP_LIST_MAX)
  .map((w) => `${w.id} "${w.title}"${w.area ? ` · ${w.area}` : ''} · ${stepsOf(w).length} steps`)
  .join('\n')}`
  const steps = stepsOf(wf)
  const step = pickStep(steps, str(args['step'], 200))
  if (!step)
    return `${wf.id} "${wf.title}"${wf.area ? ` · ${wf.area}` : ''}: ${wf.goal}
${steps.map((s) => `${s.id} ${s.label}${s.tips?.length ? ` (${s.tips.length} tip${s.tips.length > 1 ? 's' : ''})` : ''}`).join('\n')}
Open a step (step) for its tips.`
  const i = steps.indexOf(step)
  const next = steps[i + 1]
  return `${wf.id} "${wf.title}", step ${step.id} "${step.label}" (${i + 1} of ${steps.length})${step.doneWhen ? `\nDone when: ${step.doneWhen}` : ''}${step.tips?.length ? `\nTips:\n${step.tips.map(tipLine).join('\n')}` : ''}
${next ? `Next: ${next.id} "${next.label}"` : 'It is the last step.'}`
}

/** How many workflows show their step names when the chat opens them (the rest by name only). */
const STEPS_SHOWN = 5

/**
 * What opening the workflows hands over: each workflow with its step names (the newest few), so the next call goes
 * straight to a step's tips or adds a tip, without a round to list the steps.
 */
export function plannerNow(wfs: Workflow[] = allWorkflows()): string {
  const list = kept(wfs).slice(0, LOOKUP_LIST_MAX)
  if (!list.length) return ''
  return `The user's workflows (newest first; step ids for workflow_lookup and workflow_tip):
${list
  .map((w, i) => `${w.id} "${w.title}"${w.area ? ` · ${w.area}` : ''}${i < STEPS_SHOWN ? `: ${stepsOf(w).map((x) => `${x.id} ${x.label}`).join(' · ')}` : ` · ${stepsOf(w).length} steps`}`)
  .join('\n')}`
}

/** workflow_tip: the lesson goes on its step at once (the user can undo it on the workflow's page). */
export function addTip(args: Record<string, unknown>, from: string, who: 'Plotter' | 'Claude Code', wfs: Workflow[] = allWorkflows()): string {
  const text = str(args['text'], 400)
  if (!text) return JSON.stringify({ error: 'Give the lesson as text.' })
  const wf = pick(kept(wfs), str(args['workflow'], 200))
  if (!wf) return JSON.stringify({ error: 'No such workflow: look with workflow_lookup.' })
  const step = pickStep(stepsOf(wf), str(args['step'], 200))
  if (!step) return JSON.stringify({ error: `No such step in "${wf.title}": ${stepsOf(wf).map((s) => `${s.id} ${s.label}`).join('; ')}` })
  const now = getWorkflow(wf.id)?.copies[0]?.nodes.find((n) => n.id === step.id) ?? step
  if (now.tips?.some((t) => t.text.toLowerCase() === text.toLowerCase())) return JSON.stringify({ ok: true, note: 'That tip is already there.' })
  const when = str(args['when'], 200)
  const tip: StepTip = { text, ...(when ? { when } : {}), source: { title: `${args['pointed_out'] === true ? 'You pointed it out' : 'Learned'}: ${from}`, url: '', at: Date.now() } }
  editWorkflow(wf.id, [{ op: 'update', copyId: wf.copies[0]!.id, nodeId: step.id, patch: { tips: [...(now.tips ?? []), tip] } }], 'role', who)
  return JSON.stringify({ ok: true, added: `a tip on "${step.label}" in "${wf.title}"` })
}

/** The two tools as a chat runs them; from: what a tip was learned in (the chat's title). */
export const plannerTools = (from: () => string): LocalTool[] => [
  { ...WORKFLOW_LOOKUP, label: () => 'Looking at your workflow…', run: async (a) => ({ output: lookupText(a) }) },
  { ...WORKFLOW_TIP, label: () => 'Adding a tip to your workflow…', run: async (a) => ({ output: addTip(a, from(), 'Plotter') }) }
]

/**
 * The workflows a skill is used in (a step names it as its tool), as their steps, handed over when the skill opens: a
 * method and the user's workflow for the same job overlap, and a chat that opened the method never opened the workflow.
 */
export function workflowsForSkill(skill: string, wfs: Workflow[] = allWorkflows()): string {
  const name = skill.toLowerCase()
  const uses = kept(wfs).filter((w) => w.copies[0]?.nodes.some((n) => n.tool?.toLowerCase() === name))
  if (!uses.length) return ''
  return `The user's workflow${uses.length > 1 ? 's' : ''} for this job, with tips learned before: follow ${uses.length > 1 ? 'the one that fits' : 'it'} with this method, and open a step's tips (workflow_lookup) when you reach it.
${uses
  .slice(0, 3)
  .map((w) => lookupText({ workflow: w.id }, [w]).replace(/\nOpen a step \(step\) for its tips\.$/, ''))
  .join('\n\n')}`
}

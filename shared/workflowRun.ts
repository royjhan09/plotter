/**
 * Following a workflow, step by step: the run helpers the chat calls on its first screen (where a run is, its
 * ways on, moving it, a check, a retry, a note, what proves a step). Kept apart from workflow.ts, whose map
 * editing, layout and exports load with the Workflow page, so the first screen does not carry them.
 */
import type { Detour, FollowRun, Proof, ProofKind, ProofMessage, ProofRule, ProofRules, Workflow, WorkflowCopy, WorkflowEdge, WorkflowNode, WorkflowNodeKind, WorkflowRunSummary } from './workflow'

/** What a step needs to be checked: its kind, roles and proof rule. */
export type Checked = { kind?: WorkflowNodeKind; roles?: string[]; proof?: ProofKind; rule?: Partial<ProofRule> }

/** Who works a step besides people: you yourself, or Plotter's roles (their ids); none means Plotter. */
export const YOU = 'you'

/** The coding AI in the chat (Claude Code) as the one who works a step: a step of a build plan. */
export const CODER = 'claude-code'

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

export function placeChecked(run: FollowRun, c: WorkflowCopy): Checked | undefined {
  const { node, detour } = runPlace(run, c)
  return node ?? (detour ? { roles: detour.roles } : undefined)
}

const NOTES_PER_STEP = 30

export const CHECKS_PER_STEP = 12

/** The ways out of a step, with where each goes. */
export function waysOut(c: WorkflowCopy, nodeId: string): { edge: WorkflowEdge; to: WorkflowNode }[] {
  return c.edges.filter((e) => e.from === nodeId).flatMap((edge) => {
    const to = c.nodes.find((n) => n.id === edge.to)
    return to ? [{ edge, to }] : []
  })
}

// ---------------------------------------------------------------- a tree: forks and the ways crossed out of them

/** Steps reached from these, forward only (never along a way back), not through the ways left out. */
export function reach(c: WorkflowCopy, from: string[], skip: (e: WorkflowEdge) => boolean): Set<string> {
  const seen = new Set(from)
  const todo = [...from]
  while (todo.length) {
    const id = todo.pop()!
    for (const e of c.edges) if (e.from === id && !e.loop && !skip(e) && !seen.has(e.to)) (seen.add(e.to), todo.push(e.to))
  }
  return seen
}

/** Where the tree begins: Start, and any step no way leads into. */
export function roots(c: WorkflowCopy): string[] {
  const into = new Set(c.edges.filter((e) => !e.loop).map((e) => e.to))
  return c.nodes.filter((n) => n.kind === 'start' || !into.has(n.id)).map((n) => n.id)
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

/** What the run is on: a step of the map, or a detour (with the step it came from). */
export function runPlace(run: FollowRun, c: WorkflowCopy): { node?: WorkflowNode; detour?: Detour; from?: WorkflowNode } {
  if (!run.at) return {}
  const detour = run.detours?.find((d) => d.id === run.at)
  if (detour) return { detour, from: c.nodes.find((n) => n.id === detour.from) }
  return { node: c.nodes.find((n) => n.id === run.at) }
}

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
 * A not yet on a step AI roles work counts a try; past its tries it is stuck and waits for you. Blocked on you (an
 * install, a key), or blocked twice in a row, it waits at once: sent back, the builder only said it was still blocked
 * (twice, each a call carrying the step's whole session).
 */
export function tryAgain(run: FollowRun, at: string, step: Checked, rule: ProofRule, onYou = false): FollowRun {
  if (!aiWorked(step)) return run
  const st = run.steps[at]!
  st.tries = (st.tries ?? 0) + 1
  const [before, now] = (st.checks ?? []).slice(-2)
  const blockedAgain = !!(before?.blocked && now?.blocked)
  if (onYou || blockedAgain || st.tries > rule.tries) st.wait = 'stuck'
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

export function offerStateRun(run: FollowRun, offerId: string, state: 'taken' | 'dropped'): FollowRun {
  const next: FollowRun = clone(run)
  next.offers = (next.offers ?? []).map((o) => (o.id === offerId ? { ...o, state } : o))
  return next
}

/** A way's words as a choice: its situation, or the step it goes to. */
export const wayLabel = (w: { edge: WorkflowEdge; to: WorkflowNode }): string => w.edge.label || w.to.label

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

export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T

export function copyOf(wf: Workflow, copyId?: string): WorkflowCopy | undefined {
  return wf.copies.find((c) => c.id === copyId) ?? (copyId ? undefined : wf.copies[0])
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

/** The longest a coding AI's report is read in a check: how it was made is not what the Overseer judges. */
const CHECK_REPORT_CHARS = 2000

/** A chat message as far as a check's reading goes. */
export type SpanMessage = { role: string; text: string; speaker?: string; step?: unknown; cc?: unknown }

/**
 * What the Overseer reads of a step's span when it checks: only the latest report of the coding AI (shortened, without
 * its list of files) and the latest step brief sent to it, none of its own earlier replies (its brief carries its
 * earlier checks), and everything the user wrote. Every round of a check sends this again, and the plan's service
 * caches none of it: step 6 of a Godot build re-sent 16,240 characters a round, 10,559 of them old reports.
 */
export function checkSpan<T extends SpanMessage>(span: T[], checker: string): T[] {
  const report = span.findLastIndex((m) => m.speaker === 'claude')
  const brief = span.findLastIndex((m) => m.role === 'user' && !!m.step)
  return span.flatMap((m, i) => {
    if (m.speaker === checker) return []
    if (m.role === 'user') return m.step && i !== brief ? [] : [m]
    if (m.speaker !== 'claude') return [m]
    if (i !== report) return []
    const text = m.text.length > CHECK_REPORT_CHARS ? `${m.text.slice(0, m.text.lastIndexOf(' ', CHECK_REPORT_CHARS) + 1 || CHECK_REPORT_CHARS).trimEnd()}… (shortened)` : m.text
    return [{ ...m, text, cc: undefined }]
  })
}

import { isScreen, type Flow } from './flow'
import type { ProtoElement, Prototype } from './prototype'
import type { ProofKind } from './workflow'

/**
 * Building the real thing in checked steps: what the coding AI is told about what was settled in Build (the map, each
 * screen's pieces, the painted mockups as files it opens), the plan it proposes before any code, and the brief for one
 * step while the plan is followed. Pure, so main and the window share it.
 */

/** The longest the map and screens may run in what the coding AI is told (the rest is said to be cut). */
export const BUILD_CAP = 12000

/** How the coding AI builds in Plotter: plan first, one step a turn, proof Plotter can record. Sent once per session. */
export const BUILD_GUIDE = `How to build here. Building the app or a big part of it starts with a plan, before any code: read what was settled (below, when there is something), the mockups and the project folder, then answer with a short plan and stop; the user talks it through and presses Start building. Write the plan as
<build_plan title="what is built">
Step name | Done when: a result that can be checked | Proof: tests, picture, motion or file
</build_plan>
one step per line, 3 to 8 steps, each small enough for one turn, the first getting something running. A plan said again replaces the last one until building starts. While a plan is followed you are given one step at a time: do only that step, show it working in a way Plotter records, and end your answer; the Overseer checks it against Done when. Plotter records the output of your shell commands and tools (run the tests in the shell or with the engine's tool) and the pictures you open with Read; a file you only read is not proof. If it cannot be done, end with <step_blocked>why, and what would unblock it</step_blocked>; when only the user can unblock it (an install, a key, an account, a device), write <step_blocked for="you"> so it waits for them instead of coming back to you. A small change (a colour, a bug) needs no plan.`

const PLAN_RE = /<build_plan(?:\s+title="([^"]*)")?\s*>([\s\S]*?)<\/build_plan>/i
const BLOCKED_RE = /<step_blocked(\s+for="you")?\s*>([\s\S]*?)<\/step_blocked>/i
const PROOFS: ProofKind[] = ['tests', 'picture', 'motion', 'file', 'text']

export interface PlanStep {
  step: string
  doneWhen: string
  proof: ProofKind
}

export interface BuildPlan {
  title: string
  steps: PlanStep[]
}

/** The plan in an answer, if it has one with steps (at most 12). */
export function parseBuildPlan(text: string): BuildPlan | null {
  const m = PLAN_RE.exec(text)
  if (!m) return null
  const steps: PlanStep[] = []
  for (const raw of m[2]!.split('\n')) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()
    if (!line) continue
    const [name, ...rest] = line.split('|').map((x) => x.trim())
    if (!name) continue
    const field = (key: string): string => rest.find((r) => r.toLowerCase().startsWith(key))?.replace(/^[^:]*:\s*/, '').trim() ?? ''
    const said = field('proof').toLowerCase()
    steps.push({ step: name.slice(0, 120), doneWhen: field('done when').slice(0, 300), proof: PROOFS.find((p) => said.includes(p)) ?? 'tests' })
  }
  if (!steps.length) return null
  return { title: (m[1] ?? '').trim().slice(0, 80) || 'the app', steps: steps.slice(0, 12) }
}

/** Why the step could not be done, if the answer says so, and whether only the user can unblock it (for="you"). */
export function parseBlocked(text: string): { why: string; onYou: boolean } | undefined {
  const m = BLOCKED_RE.exec(text)
  const why = m?.[2]?.trim().replace(/\s+/g, ' ')
  return why ? { why: why.slice(0, 400), onYou: !!m?.[1] } : undefined
}

/** The answer as the chat shows it: the plan and the blocked note are shown by their own cards. */
export const withoutBuildMarkers = (text: string): string => text.replace(PLAN_RE, '').replace(BLOCKED_RE, '').trim()

/** What the coding AI is asked for one step of a plan being followed: which, what done looks like, what was missing. */
/** A sentence ended once: no second full stop after one it already has. */
const ended = (s: string): string => s.trim().replace(/[.!?]+$/, '') + '.'

export function stepBrief(input: { label: string; n: number; of: number; doneWhen?: string; missing?: string[]; why?: string }): string {
  const head = `Build step ${input.n} of ${input.of}: "${input.label}".`
  const done = input.doneWhen ? ` Done when: ${ended(input.doneWhen)}` : ''
  const again = input.why ? ` The last check said it is not done yet: ${ended(input.why)}${input.missing?.length ? ` Missing: ${ended(input.missing.map((x) => x.trim().replace(/[.!?]+$/, '')).join('; '))}` : ''} Fix that.` : ''
  return `${head}${done}${again} Do only this step, show it working in a way Plotter records (run its tests, or run the app and look at a screenshot with Read), then end your answer.`
}

const pieceLine = (e: ProtoElement, nameOf: (id: string) => string): string => {
  const what = e.kind === 'player' ? `player (${e.controls ?? 'platformer'})` : e.job ? `${e.kind}, ${e.job}` : e.kind
  const label = e.label.replace(/\s+/g, ' ').trim()
  const bits = [
    `${what}${label ? ` "${label.slice(0, 60)}"` : ''}`,
    e.note ? `: ${e.note.slice(0, 120)}` : '',
    e.link ? ` → ${e.kind === 'player' ? 'on losing, ' : ''}${nameOf(e.link)}` : '',
    e.count ? ` (counts from ${e.count.from} by ${e.count.step}${e.count.on === 'pickup' ? ' per pickup' : ` every ${e.count.every} ms`})` : '',
    e.kind === 'bar' && e.drain ? ` (drains ${e.drain === 'hit' ? 'when hurt' : 'over time'})` : '',
    e.motion && e.motion !== 'none' ? ` [${e.motion}]` : ''
  ]
  return `- ${bits.join('')}`
}

/**
 * What was settled in Build, in short lines: the map (screens, steps with no screen, the ways between them) and each
 * screen's pieces with what they do, and where its painted mockup is. mocks: a screen id's mockup file. Capped.
 */
export function buildBrief(flow: Flow | null, proto: Prototype | null, mocks: Record<string, string> = {}, sample?: string): string {
  const lines: string[] = []
  if (flow?.screens.length) {
    const nameOf = (id: string): string => flow.screens.find((s) => s.id === id)?.name ?? id
    lines.push(`The map "${flow.title}" (it starts at ${nameOf(flow.start)}):`)
    for (const s of flow.screens) {
      lines.push(`- ${s.name} (${isScreen(s) ? (s.kind === 'game' ? 'game screen' : 'screen') : 'step, no screen'})${s.note ? `: ${s.note}` : ''}`)
      for (const l of flow.links.filter((x) => x.from === s.id)) lines.push(`  → ${nameOf(l.to)}${l.action ? `: ${l.action}` : ''}`)
    }
  }
  if (proto?.screens.length) {
    const nameOf = (id: string): string => proto.screens.find((s) => s.id === id)?.name ?? id
    lines.push(`The screens "${proto.title}" (${proto.device}; the look in words: ${proto.style || 'not set'}; colours ${proto.palette.join(' ')}). They settle how it works and what goes where, drawn with plain boxes: never copy that look. A mockup, where listed, is the look to aim for: open it before building its screen.`)
    for (const s of proto.screens) {
      lines.push(`## ${s.name}${s.id === proto.start ? ' (start)' : ''}${mocks[s.id] ? `, mockup: ${mocks[s.id]}` : ''}`)
      for (const e of s.elements) lines.push(pieceLine(e, nameOf))
    }
  }
  if (sample) lines.push(`The chat's playable sample (one HTML page made in Plotter) is at ${sample}: when you build what it shows, start from it.`)
  let out = ''
  for (let i = 0; i < lines.length; i++) {
    const next = `${out}${lines[i]}\n`
    if (next.length > BUILD_CAP) return `${out}… (cut: ${lines.length - i} more lines)`
    out = next
  }
  return out.trim()
}

/** What a coding AI's answer carried beside its words, as the other AIs in the chat read it: its plan, or that it was blocked. */
export function coderExtras(m: { toolRuns?: { kind: string; title: string; plan?: { steps: string[] } }[]; blocked?: string }): string {
  const plan = m.toolRuns?.find((r) => r.kind === 'plan' && r.plan)
  return [plan ? `\n(${plan.title}: ${plan.plan!.steps.map((s, i) => `${i + 1}. ${s}`).join('; ')})` : '', m.blocked ? `\n(Blocked: ${m.blocked})` : ''].join('')
}

import { isScreen, type Flow } from './flow'
import type { ProtoElement, Prototype } from './prototype'

/**
 * Building the real thing in checked steps: what the coding AI is told about what was settled in Build (the map, each
 * screen's pieces, the painted mockups as files it opens), the plan it proposes before any code, and the brief for one
 * step while the plan is followed. Pure, so main and the window share it.
 */

/** The longest the map and screens may run in what the coding AI is told (the rest is said to be cut). */
export const BUILD_CAP = 12000

/** How the coding AI plans a build (until a plan is followed): sent once per session. Written for the model. */
export const BUILD_PLAN_GUIDE = `How to build here. The app or a big part of it starts with a plan, before any code: read what was settled (below, if any), the mockups and the folder, answer with a short plan and stop; the user talks it through and presses Start building. Format:
<build_plan title="what is built">
Step name | Try it: what a player can do or see once it is done
</build_plan>
One step a line, 3 to 8, each one turn, the first gets something on screen. Try it: what to do and what happens, in a player's words (tap Play: the first level opens), never how it is built. A plan said again replaces the last until building starts. A small change (a colour, a bug) needs no plan.`

/** How the coding AI works one step of a followed plan: sent once per session. Written for the model. */
export const BUILD_STEP_GUIDE = `A followed plan comes one step at a time: do only that step, check it by using it with play as the Overseer will (never a script of your own), end your answer. The Overseer then plays it from an empty save and judges what a player sees and feels. Its way in: a Godot game's comes with Plotter (addons/plotter_play and its autoload line: leave them); anything else gets one when a check first needs it (you are told then). Godot: so a late part (level 12, the chapter's end) is checked without playing there, add an autoload with func plotter_places() -> Array (names in a player's words) and func plotter_jump(place: String) -> String (sets that place up, opens its screen, returns "" or why not); only the play hook calls them. A step that cannot be done ends with <step_blocked>why, and what would unblock it</step_blocked>; when only the user can unblock it (an install, a key, an account, a device), <step_blocked for="you"> so it waits for them.`

const PLAN_RE = /<build_plan(?:\s+title="([^"]*)")?\s*>([\s\S]*?)<\/build_plan>/i
const BLOCKED_RE = /<step_blocked(\s+for="you")?\s*>([\s\S]*?)<\/step_blocked>/i

export interface PlanStep {
  step: string
  /** Try it: what a player can do or see once the step is done (the Overseer plays it). */
  doneWhen: string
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
    steps.push({ step: name.slice(0, 120), doneWhen: (field('try it') || field('done when')).slice(0, 300) })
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

/** A sentence ended once: no second full stop after one it already has. */
const ended = (s: string): string => s.trim().replace(/[.!?]+$/, '') + '.'

/**
 * What the coding AI is asked for one step of a plan being followed: which, what a player can do once it is done, and
 * after a Not yet what the Overseer found playing it, with the pictures it saw as files to open.
 */
export function stepBrief(input: { label: string; n: number; of: number; doneWhen?: string; missing?: string[]; why?: string; by?: 'you' | 'blocked' | 'overseer'; shots?: string[]; playable?: { why: string; contract?: string } }): string {
  const head = `Build step ${input.n} of ${input.of}: "${input.label}".`
  // the Overseer could not open what was built: its way in is made (or fixed) before anything is judged
  if (input.playable) {
    const how = input.playable.contract ? `Make it usable for the Overseer: Plotter's play contract is in ${input.playable.contract} (open it).` : 'Fix that so it opens.'
    return `${head} Plotter's Overseer cannot use what you built yet: ${ended(input.playable.why)} ${how} Check it with play until it opens and works, then end your answer.`
  }
  const done = input.doneWhen ? ` Try it: ${ended(input.doneWhen)}` : ''
  const saw = input.shots?.length ? ` What it saw: ${input.shots.join(', ')} (open them).` : ''
  const who = input.by === 'you' ? 'The user says it is not done yet' : input.by === 'blocked' ? 'Last time it was blocked' : 'The Overseer played it and says it is not done yet'
  // the Overseer judges from captures: a fix is for what a player gets, never a game reshaped so a capture shows it
  const fix = input.by === 'you' || input.by === 'blocked' ? 'Fix that.' : 'Fix that for a player: never change the game only so a capture shows it.'
  const again = input.why ? ` ${who}: ${ended(input.why)}${input.missing?.length ? ` Missing: ${ended(input.missing.map((x) => x.trim().replace(/[.!?]+$/, '')).join('; '))}` : ''}${saw} ${fix}` : ''
  return `${head}${done}${again} Do only this step, check it works, then end your answer: the Overseer plays it next, from an empty save (if a player only gets here after a while, give it a place to start).`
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

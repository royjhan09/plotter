import type { PlanWho, UsageCall, UsageGroup, UsagePart, UsagePlan, UsageSummary } from '../shared/api'

/**
 * Where the plans' tokens went, from the usage record (Settings › Usage): each plan's total, what its calls were for,
 * per day, and for one group what its calls carried, how often a reply used each part and what opening it only when
 * needed would change. Plain sums: no model is asked.
 */

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** What a call was for, as the page groups it. */
export function groupOf(who: PlanWho, tag: string): { key: string; label: string } {
  if (who === 'claude') {
    if (tag === 'claude-code:build') return { key: 'build', label: 'Build steps' }
    if (tag === 'claude-code:study') return { key: 'study', label: 'Played studies' }
    return { key: 'code', label: 'Claude Code chats' }
  }
  if (tag === 'chat') return { key: 'chat', label: 'Chats' }
  if (tag === 'study') return { key: 'study', label: 'Studies' }
  if (tag === 'check') return { key: 'check', label: 'Overseer checks' }
  if (tag === 'guest:workflow') return { key: 'mapper', label: 'Workflow mapper' }
  if (tag.startsWith('role:')) return { key: 'roles', label: 'Roles' }
  if (tag.startsWith('member:')) return { key: 'team', label: 'Team chats' }
  if (tag.startsWith('lab')) return { key: 'lab', label: 'Lab tests' }
  if (tag === 'earlier') return { key: 'earlier', label: 'Before the record' }
  return { key: 'other', label: 'Other calls' }
}

const LABELS: Record<string, string> = {
  base: 'Base instructions',
  history: 'Conversation',
  skills: 'Skills list',
  capabilities: 'Capabilities list',
  python: 'Python',
  canvas: 'Canvas note',
  lab: 'Lab note',
  guests: 'Guests offer',
  decide: 'Decide note',
  role: 'Role',
  project: 'Project note',
  web: 'Web search',
  workflow: 'Workflow guide',
  follow: 'Following a workflow',
  'follow-now': 'Where the workflow is',
  'follow-check': 'Check brief',
  intro: 'Intro',
  ask: 'Ask',
  build: 'Build guide',
  design_kit: 'Design kit note',
  performance_kit: 'Performance kit note',
  browser: 'Browser note',
  plotter: 'Plotter tool specs'
}
const labelOf = (name: string): string => LABELS[name] ?? name.charAt(0).toUpperCase() + name.slice(1).replace(/[-_]/g, ' ')

/** Parts every call needs, never a candidate for loading later. */
const ALWAYS = new Set(['base', 'history', 'ask', 'intro'])
/** Characters per token when the record has no first rounds to measure it from (English text). */
const CHARS_PER_TOKEN = 4

const tokensOf = (e: UsageCall): number => e.input + e.output
const callsOf = (e: UsageCall): number => e.calls ?? 1

export function summarize(entries: UsageCall[], days: number, now: number, focus?: { who: PlanWho; group: string }): UsageSummary {
  const from = now - days * DAY
  const inRange = entries.filter((e) => e.at >= from && e.at <= now)
  const plans: UsagePlan[] = (['chatgpt', 'claude'] as const).map((who) => {
    const mine = inRange.filter((e) => e.who === who)
    const groups = new Map<string, UsageGroup>()
    for (const e of mine) {
      const g = groupOf(who, e.tag)
      const had = groups.get(g.key) ?? { ...g, tokens: 0, calls: 0 }
      had.tokens += tokensOf(e)
      had.calls += callsOf(e)
      if (e.costUsd) had.costUsd = (had.costUsd ?? 0) + e.costUsd
      groups.set(g.key, had)
    }
    const cost = mine.reduce((n, e) => n + (e.costUsd ?? 0), 0)
    return {
      who,
      tokens: mine.reduce((n, e) => n + tokensOf(e), 0),
      cached: mine.reduce((n, e) => n + e.cached, 0),
      calls: mine.reduce((n, e) => n + callsOf(e), 0),
      ...(cost ? { costUsd: cost } : {}),
      groups: [...groups.values()].sort((a, b) => b.tokens - a.tokens),
      steps: steps(mine, days, now)
    }
  })
  const pick = focus ?? defaultFocus(plans, inRange)
  return { days, plans, ...(pick ? { focus: { ...pick, ...parts(inRange.filter((e) => e.who === pick.who && groupOf(pick.who, e.tag).key === pick.group)), label: plans.find((p) => p.who === pick.who)?.groups.find((g) => g.key === pick.group)?.label ?? pick.group } } : {}) }
}

/** The group to look into first: the biggest whose calls say what they carried (ChatGPT's first: its parts show use). */
function defaultFocus(plans: UsagePlan[], entries: UsageCall[]): { who: PlanWho; group: string } | undefined {
  for (const p of plans) for (const g of p.groups) if (entries.some((e) => e.who === p.who && (e.parts || e.tools) && groupOf(p.who, e.tag).key === g.key)) return { who: p.who, group: g.key }
  return undefined
}

/** Per hour for one day, else per day, oldest first. */
function steps(mine: UsageCall[], days: number, now: number): UsagePlan['steps'] {
  const hourly = days <= 1
  const n = hourly ? 24 : days
  const size = hourly ? HOUR : DAY
  const start = (t: number): number => {
    const d = new Date(t)
    if (hourly) d.setMinutes(0, 0, 0)
    else d.setHours(0, 0, 0, 0)
    return d.getTime()
  }
  const last = start(now)
  const out = Array.from({ length: n }, (_, i) => {
    const at = hourly ? last - (n - 1 - i) * size : start(last - (n - 1 - i) * size + HOUR * 12)
    const d = new Date(at)
    return { at, label: hourly ? `${d.getHours()}` : d.toLocaleDateString([], { weekday: 'short', day: 'numeric' }), tokens: 0, calls: 0 }
  })
  for (const e of mine) {
    const at = start(e.at)
    const s = out.find((x) => x.at === at)
    if (!s) continue
    s.tokens += tokensOf(e)
    s.calls += callsOf(e)
  }
  return out.map(({ label, tokens, calls }) => ({ label, tokens, calls }))
}

/**
 * What a group's calls carried, part by part. A part's tokens are its characters at the rate this record measures
 * (a reply's first round carries nothing but its set-up, conversation and tool specs). A reply used a part when it
 * called one of the part's tools or wrote the block it asks for. Opening a part only when needed costs a round each
 * time it is used and saves its tokens on every round of every reply that does not use it, so it pays when
 * (replies not using it) × (its tokens per reply) > (replies using it) × (a round); a part never used in n replies is
 * idle when even the use rate n could still hide (at most 3 in n, with 95% confidence) would not make keeping it pay.
 */
function parts(mine: UsageCall[]): { replies: number; calls: number; parts: UsagePart[] } {
  const calls = mine.filter((e) => callsOf(e) > 0 && (e.parts || e.tools))
  const byReply = new Map<string, UsageCall[]>()
  for (const e of mine) {
    const key = e.reply ?? `${e.at}`
    byReply.set(key, [...(byReply.get(key) ?? []), e])
  }
  // characters per token, from first rounds (only what Plotter sent); Claude Code's turns carry its own on top
  let chars = 0
  let tokens = 0
  for (const list of byReply.values()) {
    const first = list.filter((e) => callsOf(e) > 0 && e.parts).sort((a, b) => a.at - b.at)[0]
    if (!first || first.who !== 'chatgpt' || !first.input) continue
    chars += sum(first.parts) + sum(first.tools)
    tokens += first.input
  }
  const rate = tokens && chars ? chars / tokens : CHARS_PER_TOKEN
  const round = calls.length ? calls.reduce((n, e) => n + e.input / callsOf(e), 0) / calls.length : 0
  const names = new Set<string>()
  for (const e of calls) for (const k of [...Object.keys(e.parts ?? {}), ...Object.keys(e.tools ?? {})]) names.add(k)
  // a part whose use can be seen: one that brings tools, or one used by a block in the reply
  const visible = (name: string): boolean => calls.some((e) => e.tools?.[name]) || TEXT_PARTS.has(name)
  const rows: UsagePart[] = []
  for (const name of names) {
    const carrying = calls.filter((e) => (e.parts?.[name] ?? 0) + (e.tools?.[name] ?? 0) > 0)
    // carried on every call of a reply or turn (a Claude Code turn's brief rides on each of its calls)
    const size = carrying.reduce((n, e) => n + ((e.parts?.[name] ?? 0) + (e.tools?.[name] ?? 0)) * callsOf(e), 0)
    const replies = new Set(carrying.map((e) => e.reply ?? `${e.at}`))
    const row: UsagePart = { name, label: labelOf(name), chars: Math.round(carrying.reduce((n, e) => n + (e.parts?.[name] ?? 0) + (e.tools?.[name] ?? 0), 0) / Math.max(1, carrying.length)), tokens: Math.round(size / rate), replies: replies.size }
    if (!ALWAYS.has(name) && visible(name)) {
      const usedIn = [...replies].filter((r) => (byReply.get(r) ?? []).some((e) => (e.used ?? []).some((u) => u.startsWith(`${name}.`))))
      const perReply = row.tokens / Math.max(1, replies.size)
      row.used = usedIn.length
      row.saving = Math.round((replies.size - usedIn.length) * perReply - usedIn.length * round)
      // the most it could be used and still go unseen in these replies (rule of three) would not make keeping it pay
      if (!usedIn.length && round > 0 && (3 / replies.size) * round < perReply) row.idle = true
    }
    rows.push(row)
  }
  return { replies: byReply.size, calls: mine.reduce((n, e) => n + callsOf(e), 0), parts: rows.sort((a, b) => b.tokens - a.tokens) }
}

const TEXT_PARTS = new Set(['canvas', 'decide', 'lab', 'guests'])
const sum = (r?: Record<string, number>): number => Object.values(r ?? {}).reduce((n, v) => n + v, 0)

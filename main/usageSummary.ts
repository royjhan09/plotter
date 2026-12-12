import type { PlanWho, ProjectRun, UsageCall, UsageGroup, UsageOutcome, UsagePart, UsagePlan, UsageSummary } from '../shared/api'
import { dayOf } from './callRecord'

/**
 * Where the plans' tokens went, from the usage record (Settings › Analysis): each plan's total, what its calls were for,
 * per day, and for one group what its calls carried, how often a reply used each part and what opening it only when
 * needed would change. Plain sums over each day's rollup (rollUp: a few kB a day, whatever the day held), so a month
 * costs the same to show as a quiet week; no model is asked.
 */

/** What a call was for, as the page groups it. */
export function groupOf(who: PlanWho, tag: string): { key: string; label: string } {
  if (who === 'claude') {
    if (tag === 'claude-code:build') return { key: 'build', label: 'Build steps' }
    if (tag === 'claude-code:study') return { key: 'study', label: 'Played studies' }
    if (tag === 'claude-code:fix') return { key: 'fix', label: 'Fixes' }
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
const sum = (r?: Record<string, number>): number => Object.values(r ?? {}).reduce((n, v) => n + v, 0)
const TEXT_PARTS = new Set(['canvas', 'decide', 'lab', 'guests'])

/** One part's sums for a day: what it carried and in how many replies, and how many of those used it. */
interface PartRoll {
  /** Characters, summed over the rounds that carried it (n of them). */
  chars: number
  n: number
  /** Characters times calls (a Claude Code turn's brief rides on each of its calls). */
  size: number
  replies: number
  used: number
  /** It brings tools, so its use shows. */
  tool?: 1
}
/** A day's sums for one kind of call (who|tag). */
interface KeyRoll {
  tokens: number
  cached: number
  calls: number
  costUsd: number
  replies: number
  /** Rounds that say what they carried, and their input per call summed (an average round). */
  rounds: number
  roundSum: number
  /** First rounds' characters and input tokens (the characters-to-tokens rate). */
  rateChars: number
  rateTokens: number
  parts: Record<string, PartRoll>
  /** Replies that did not end as asked, and their tokens, by how they ended (UsageCall.outcome). */
  lost?: Partial<Record<UsageOutcome, { tokens: number; replies: number }>>
  /** Replies timed, their time summed (ms: a reply's rounds, or a Claude Code turn) and the slowest. */
  timed?: number
  ms?: number
  slowest?: number
}
/** A day of the usage record, summed: per hour per plan, and per kind of call. */
export interface UsageDay {
  hours: Partial<Record<PlanWho, { tokens: number[]; calls: number[] }>>
  keys: Record<string, KeyRoll>
  /** The same per chat, without what each part carried (a project's cost is its chats' sums: projectDays). */
  chats?: Record<string, UsageDay>
}
/** Bumped when UsageDay changes shape: the kept days are summed again. */
export const USAGE_DAY_VERSION = 3

export function rollUp(entries: UsageCall[]): UsageDay {
  const byChat = new Map<string, UsageCall[]>()
  for (const e of entries) if (e.chat) byChat.set(e.chat, [...(byChat.get(e.chat) ?? []), e])
  return { ...rollDay(entries, true), chats: Object.fromEntries([...byChat].map(([chat, list]) => [chat, rollDay(list, false)])) }
}

/**
 * A project's days: each day the sums of the chats in it (read now, so a chat moved to another project takes its cost
 * with it), shaped as the whole record's days so the same summaries read them. Days rolled up before the record kept
 * chats are left out, and then countedFrom says where it starts.
 */
export function projectDays(rolls: { day: string; r: UsageDay }[], chats: Set<string>): { days: { day: string; r: UsageDay }[]; countedFrom?: string } {
  const kept = rolls.filter(({ r }) => r.chats)
  return {
    days: kept.map(({ day, r }) => ({ day, r: mergeDays(Object.entries(r.chats ?? {}).filter(([c]) => chats.has(c)).map(([, d]) => d)) })),
    ...(kept[0] && kept.length < rolls.length ? { countedFrom: kept[0].day } : {})
  }
}

/** Days (or chats of a day) added together; what each part carried is not kept per chat, so it is left out. */
function mergeDays(list: UsageDay[]): UsageDay {
  const out: UsageDay = { hours: {}, keys: {} }
  for (const d of list) {
    for (const [who, h] of Object.entries(d.hours) as [PlanWho, { tokens: number[]; calls: number[] }][]) {
      const o = (out.hours[who] ??= { tokens: Array<number>(24).fill(0), calls: Array<number>(24).fill(0) })
      h.tokens.forEach((v, i) => (o.tokens[i]! += v))
      h.calls.forEach((v, i) => (o.calls[i]! += v))
    }
    for (const [k, kr] of Object.entries(d.keys)) {
      const o = (out.keys[k] ??= { tokens: 0, cached: 0, calls: 0, costUsd: 0, replies: 0, rounds: 0, roundSum: 0, rateChars: 0, rateTokens: 0, parts: {} })
      for (const f of ['tokens', 'cached', 'calls', 'costUsd', 'replies', 'rounds', 'roundSum', 'rateChars', 'rateTokens'] as const) o[f] += kr[f]
      for (const [oc, l] of Object.entries(kr.lost ?? {}) as [UsageOutcome, { tokens: number; replies: number }][]) {
        const ol = ((o.lost ??= {})[oc] ??= { tokens: 0, replies: 0 })
        ol.tokens += l.tokens
        ol.replies += l.replies
      }
      if (kr.timed) {
        o.timed = (o.timed ?? 0) + kr.timed
        o.ms = (o.ms ?? 0) + (kr.ms ?? 0)
        o.slowest = Math.max(o.slowest ?? 0, kr.slowest ?? 0)
      }
    }
  }
  return out
}

/** A list of calls summed by plan and hour and by kind of call; withParts: what each part carried, too. */
function rollDay(entries: UsageCall[], withParts: boolean): UsageDay {
  const day: UsageDay = { hours: {}, keys: {} }
  const byKey = new Map<string, UsageCall[]>()
  for (const e of entries) {
    const h = (day.hours[e.who] ??= { tokens: Array<number>(24).fill(0), calls: Array<number>(24).fill(0) })
    const at = new Date(e.at).getHours()
    h.tokens[at]! += tokensOf(e)
    h.calls[at]! += callsOf(e)
    const k = `${e.who}|${e.tag}`
    byKey.set(k, [...(byKey.get(k) ?? []), e])
  }
  for (const [k, list] of byKey) {
    const byReply = new Map<string, UsageCall[]>()
    for (const e of list) {
      const r = e.reply ?? `${e.at}`
      byReply.set(r, [...(byReply.get(r) ?? []), e])
    }
    const rounds = list.filter((e) => callsOf(e) > 0 && (e.parts || e.tools))
    const roll: KeyRoll = { tokens: 0, cached: 0, calls: 0, costUsd: 0, replies: byReply.size, rounds: rounds.length, roundSum: 0, rateChars: 0, rateTokens: 0, parts: {} }
    for (const e of list) {
      roll.tokens += tokensOf(e)
      roll.cached += e.cached
      roll.calls += callsOf(e)
      roll.costUsd += e.costUsd ?? 0
    }
    for (const e of rounds) roll.roundSum += e.input / callsOf(e)
    // how each reply ended, and how long it took
    for (const rl of byReply.values()) {
      const outcome = rl.find((e) => e.outcome)?.outcome
      if (outcome) {
        const l = ((roll.lost ??= {})[outcome] ??= { tokens: 0, replies: 0 })
        l.tokens += rl.reduce((n, e) => n + tokensOf(e), 0)
        l.replies += 1
      }
      const ms = rl.reduce((n, e) => n + (e.ms ?? 0), 0)
      if (!ms) continue
      roll.timed = (roll.timed ?? 0) + 1
      roll.ms = (roll.ms ?? 0) + ms
      roll.slowest = Math.max(roll.slowest ?? 0, ms)
    }
    // characters per token from first rounds (only what Plotter sent); Claude Code's turns carry its own on top
    for (const rl of byReply.values()) {
      const first = rl.filter((e) => callsOf(e) > 0 && e.parts).sort((a, b) => a.at - b.at)[0]
      if (!first || first.who !== 'chatgpt' || !first.input) continue
      roll.rateChars += sum(first.parts) + sum(first.tools)
      roll.rateTokens += first.input
    }
    const names = new Set<string>()
    if (withParts) for (const e of rounds) for (const n of [...Object.keys(e.parts ?? {}), ...Object.keys(e.tools ?? {})]) names.add(n)
    for (const name of names) {
      const p: PartRoll = { chars: 0, n: 0, size: 0, replies: 0, used: 0 }
      const replies = new Set<string>()
      for (const e of rounds) {
        const c = (e.parts?.[name] ?? 0) + (e.tools?.[name] ?? 0)
        if (!c) continue
        p.chars += c
        p.n += 1
        p.size += c * callsOf(e)
        if (e.tools?.[name]) p.tool = 1
        replies.add(e.reply ?? `${e.at}`)
      }
      p.replies = replies.size
      p.used = [...replies].filter((r) => (byReply.get(r) ?? []).some((e) => (e.used ?? []).some((u) => u.startsWith(`${name}.`)))).length
      roll.parts[name] = p
    }
    day.keys[k] = roll
  }
  return day
}

/** The days a range covers: today and the days before it, whole local days. */
export function rangeStart(days: number, now: number): number {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - (days - 1))
  return d.getTime()
}

const whoOf = (key: string): PlanWho => key.slice(0, key.indexOf('|')) as PlanWho
const tagOf = (key: string): string => key.slice(key.indexOf('|') + 1)

/** The page's sums from the range's days (oldest first, today last); one day shows by the hour. */
export function summarize(rolls: { day: string; r: UsageDay }[], days: number, now: number, focus?: { who: PlanWho; group: string }): UsageSummary {
  const plans: UsagePlan[] = (['chatgpt', 'claude'] as const).map((who) => {
    const groups = new Map<string, UsageGroup>()
    let tokens = 0
    let cached = 0
    let calls = 0
    let cost = 0
    const lost: UsagePlan['lost'] = {}
    let timed = 0
    let ms = 0
    let slowest = 0
    for (const { r } of rolls)
      for (const [k, kr] of Object.entries(r.keys)) {
        if (whoOf(k) !== who) continue
        const g = groupOf(who, tagOf(k))
        const had = groups.get(g.key) ?? { ...g, tokens: 0, calls: 0 }
        had.tokens += kr.tokens
        had.calls += kr.calls
        for (const [o, l] of Object.entries(kr.lost ?? {}) as [UsageOutcome, { tokens: number; replies: number }][]) {
          had.lost = (had.lost ?? 0) + l.tokens
          const p = (lost[o] ??= { tokens: 0, replies: 0 })
          p.tokens += l.tokens
          p.replies += l.replies
        }
        timed += kr.timed ?? 0
        ms += kr.ms ?? 0
        slowest = Math.max(slowest, kr.slowest ?? 0)
        if (kr.costUsd) had.costUsd = (had.costUsd ?? 0) + kr.costUsd
        groups.set(g.key, had)
        tokens += kr.tokens
        cached += kr.cached
        calls += kr.calls
        cost += kr.costUsd
      }
    return { who, tokens, cached, calls, ...(cost ? { costUsd: cost } : {}), groups: [...groups.values()].sort((a, b) => b.tokens - a.tokens), lost, timed, ms, slowest, steps: steps(rolls, who, days, now) }
  })
  const pick = focus ?? defaultFocus(plans, rolls)
  if (!pick) return { days, plans }
  const label = plans.find((p) => p.who === pick.who)?.groups.find((g) => g.key === pick.group)?.label ?? pick.group
  const mine = rolls.flatMap(({ r }) => Object.entries(r.keys).filter(([k]) => whoOf(k) === pick.who && groupOf(pick.who, tagOf(k)).key === pick.group).map(([, kr]) => kr))
  return { days, plans, focus: { ...pick, label, ...parts(mine) } }
}

/** What all of one plan's calls in the range carried, part by part (the Analysis page's features read it). */
export const partsOfPlan = (rolls: { r: UsageDay }[], who: PlanWho): UsagePart[] =>
  parts(rolls.flatMap(({ r }) => Object.entries(r.keys).filter(([k]) => whoOf(k) === who).map(([, kr]) => kr))).parts

/** The group to look into first: the biggest whose calls say what they carried (ChatGPT's first: its parts show use). */
function defaultFocus(plans: UsagePlan[], rolls: { r: UsageDay }[]): { who: PlanWho; group: string } | undefined {
  for (const p of plans)
    for (const g of p.groups) if (rolls.some(({ r }) => Object.entries(r.keys).some(([k, kr]) => kr.rounds > 0 && whoOf(k) === p.who && groupOf(p.who, tagOf(k)).key === g.key))) return { who: p.who, group: g.key }
  return undefined
}

/** Per hour for one day, else per day, oldest first. */
function steps(rolls: { day: string; r: UsageDay }[], who: PlanWho, days: number, now: number): UsagePlan['steps'] {
  if (days <= 1) {
    const h = rolls.at(-1)?.r.hours[who]
    return Array.from({ length: 24 }, (_, i) => ({ label: `${i}`, tokens: h?.tokens[i] ?? 0, calls: h?.calls[i] ?? 0 }))
  }
  const by = new Map(rolls.map(({ day, r }) => [day, r.hours[who]]))
  const first = rangeStart(days, now)
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(first)
    d.setDate(d.getDate() + i)
    const h = by.get(dayOf(d.getTime()))
    return { label: d.toLocaleDateString([], { weekday: 'short', day: 'numeric' }), tokens: sum0(h?.tokens), calls: sum0(h?.calls) }
  })
}
const sum0 = (a?: number[]): number => (a ?? []).reduce((n, v) => n + v, 0)

/**
 * What a group's calls carried, part by part. A part's tokens are its characters at the rate this record measures
 * (a reply's first round carries nothing but its set-up, conversation and tool specs). A reply used a part when it
 * called one of the part's tools or wrote the block it asks for. Opening a part only when needed costs a round each
 * time it is used and saves its tokens on every round of every reply that does not use it, so it pays when
 * (replies not using it) × (its tokens per reply) > (replies using it) × (a round); a part never used in n replies is
 * idle when even the use rate n could still hide (at most 3 in n, with 95% confidence) would not make keeping it pay.
 */
function parts(mine: KeyRoll[]): { replies: number; calls: number; parts: UsagePart[] } {
  const rateChars = mine.reduce((n, k) => n + k.rateChars, 0)
  const rateTokens = mine.reduce((n, k) => n + k.rateTokens, 0)
  const rate = rateChars && rateTokens ? rateChars / rateTokens : CHARS_PER_TOKEN
  const rounds = mine.reduce((n, k) => n + k.rounds, 0)
  const round = rounds ? mine.reduce((n, k) => n + k.roundSum, 0) / rounds : 0
  const all = new Map<string, PartRoll>()
  for (const k of mine)
    for (const [name, p] of Object.entries(k.parts)) {
      const had = all.get(name) ?? { chars: 0, n: 0, size: 0, replies: 0, used: 0 }
      all.set(name, { chars: had.chars + p.chars, n: had.n + p.n, size: had.size + p.size, replies: had.replies + p.replies, used: had.used + p.used, ...(had.tool || p.tool ? { tool: 1 as const } : {}) })
    }
  const rows: UsagePart[] = []
  for (const [name, p] of all) {
    const row: UsagePart = { name, label: labelOf(name), chars: Math.round(p.chars / Math.max(1, p.n)), tokens: Math.round(p.size / rate), replies: p.replies }
    // a part whose use can be seen: one that brings tools, or one used by a block in the reply
    if (!ALWAYS.has(name) && (p.tool || TEXT_PARTS.has(name))) {
      const perReply = row.tokens / Math.max(1, p.replies)
      row.used = p.used
      row.saving = Math.round((p.replies - p.used) * perReply - p.used * round)
      // the most it could be used and still go unseen in these replies (rule of three) would not make keeping it pay
      if (!p.used && round > 0 && (3 / p.replies) * round < perReply) row.idle = true
    }
    rows.push(row)
  }
  return { replies: mine.reduce((n, k) => n + k.replies, 0), calls: mine.reduce((n, k) => n + k.calls, 0), parts: rows.sort((a, b) => b.tokens - a.tokens) }
}

/** At most this many runs are listed, the costliest first. */
export const RUNS_MAX = 30

/**
 * A project's runs over the days given: each chat it holds (a Claude Code run under a chat counts as that chat's),
 * removed ones too, summed from the days' per-chat rollups: tokens, cache, calls, cost, time and what the tokens went on.
 */
export function runsOf(rolls: { day: string; r: UsageDay }[], chats: Map<string, { run: string; title: string; removed?: boolean }>): ProjectRun[] {
  const runs = new Map<string, ProjectRun & { by: Map<string, { tokens: number; costUsd: number }> }>()
  for (const { r } of rolls)
    for (const [chat, d] of Object.entries(r.chats ?? {})) {
      const c = chats.get(chat)
      if (!c) continue
      const head = chats.get(c.run) ?? c
      let run = runs.get(c.run)
      if (!run) {
        run = { chatId: c.run, title: head.title, ...(head.removed ? { removed: true } : {}), tokens: 0, cached: 0, calls: 0, costUsd: 0, replies: 0, ms: 0, slowest: 0, work: [], by: new Map() }
        runs.set(c.run, run)
      }
      for (const [k, kr] of Object.entries(d.keys)) {
        run.tokens += kr.tokens
        run.cached += kr.cached
        run.calls += kr.calls
        run.costUsd += kr.costUsd
        run.replies += kr.replies
        run.ms += kr.ms ?? 0
        run.slowest = Math.max(run.slowest, kr.slowest ?? 0)
        const label = groupOf(whoOf(k), tagOf(k)).label
        const w = run.by.get(label) ?? { tokens: 0, costUsd: 0 }
        w.tokens += kr.tokens
        w.costUsd += kr.costUsd
        run.by.set(label, w)
      }
    }
  return [...runs.values()]
    .filter((r) => r.tokens > 0)
    .map(({ by, ...r }) => ({ ...r, work: [...by].map(([label, w]) => ({ label, ...w })).sort((a, b) => b.tokens - a.tokens) }))
    .sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens)
    .slice(0, RUNS_MAX)
}

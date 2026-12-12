import { describe, expect, it } from 'vitest'
import { groupOf, projectDays, rangeStart, rollUp, runsOf, summarize as fromDays } from './usageSummary'
import { dayOf } from './callRecord'
import type { UsageCall } from '../shared/api'

const NOW = new Date(2026, 11, 9, 15, 0).getTime()
const H = 3_600_000
const call = (over: Partial<UsageCall>): UsageCall => ({ at: NOW - H, who: 'chatgpt', tag: 'chat', input: 1000, cached: 0, output: 100, ...over })
/** As the record hands them over: the range's days, each rolled up, oldest first. */
const summarize = (entries: UsageCall[], days: number, now: number, focus?: Parameters<typeof fromDays>[3]) => {
  const byDay = new Map<string, UsageCall[]>()
  for (const e of entries) if (e.at >= rangeStart(days, now)) byDay.set(dayOf(e.at), [...(byDay.get(dayOf(e.at)) ?? []), e])
  return fromDays([...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([day, list]) => ({ day, r: rollUp(list) })), days, now, focus)
}

describe('usage summary', () => {
  it('groups each plan by what its calls were for, biggest first, per day', () => {
    const s = summarize(
      [
        call({ tag: 'study', input: 5000 }),
        call({ tag: 'chat' }),
        call({ tag: 'check', at: NOW - 30 * H, input: 900 }),
        call({ who: 'claude', tag: 'claude-code:build', calls: 40, input: 900_000, cached: 880_000, costUsd: 3 }),
        call({ tag: 'chat', at: NOW - 9 * 24 * H })
      ],
      7,
      NOW
    )
    const gpt = s.plans[0]!
    expect(gpt.groups.map((g) => [g.label, g.tokens])).toEqual([['Studies', 5100], ['Chats', 1100], ['Overseer checks', 1000]])
    expect(gpt.steps).toHaveLength(7)
    expect(gpt.steps.at(-1)!.tokens).toBe(6200)
    expect(gpt.steps.at(-2)!.tokens).toBe(1000)
    const claude = s.plans[1]!
    expect(claude).toMatchObject({ tokens: 900_100, cached: 880_000, calls: 40, costUsd: 3 })
    expect(claude.groups[0]!.label).toBe('Build steps')
  })

  it('shows what a group carried, how often replies used it and what opening it when needed would save', () => {
    const entries: UsageCall[] = []
    for (let i = 0; i < 30; i++) {
      const reply = `r${i}`
      entries.push(call({ reply, input: 1000, parts: { base: 2000, history: 1000, decide: 400, python: 300 }, tools: { python: 100 }, used: i < 10 ? ['python.run_python'] : [] }))
      if (i < 10) entries.push(call({ reply, input: 1200, parts: { base: 2000, history: 1000, decide: 400, python: 300 }, tools: { python: 100 } }))
    }
    const f = summarize(entries, 7, NOW, { who: 'chatgpt', group: 'chat' }).focus!
    expect(f).toMatchObject({ label: 'Chats', replies: 30, calls: 40 })
    const row = (n: string) => f.parts.find((p) => p.name === n)!
    // 3,800 characters a first round for 1,000 tokens
    expect(row('base')).toMatchObject({ chars: 2000, tokens: Math.round((2000 * 40) / 3.8) })
    expect(row('base').used).toBeUndefined()
    expect(row('python')).toMatchObject({ replies: 30, used: 10, chars: 400 })
    expect(row('decide')).toMatchObject({ used: 0, idle: true })
    expect(row('decide').saving).toBeGreaterThan(0)
    expect(row('python').idle).toBeUndefined()
  })

  it('shows one day by the hour, and a rollup survives a trip through JSON', () => {
    const s = summarize([call({ at: NOW - 2 * H, input: 400 }), call({ at: NOW - 20 * H, input: 9000 })], 1, NOW)
    expect(s.plans[0]!.steps).toHaveLength(24)
    expect(s.plans[0]!.steps[13]!.tokens).toBe(500)
    // yesterday is not today
    expect(s.plans[0]!.tokens).toBe(500)
    const r = rollUp([call({ reply: 'a', parts: { base: 100 }, tools: { python: 50 }, used: ['python.run'] })])
    expect(JSON.parse(JSON.stringify(r))).toEqual(r)
  })

  it('counts the tokens of replies that did not end as asked, and how long replies took', () => {
    const day = rollUp([
      call({ reply: 'a', ms: 2000 }),
      call({ reply: 'a', ms: 1000 }),
      call({ reply: 'b', ms: 500 }),
      call({ reply: 'b', calls: 0, input: 0, output: 0, outcome: 'stopped' }),
      call({ who: 'claude', tag: 'claude-code:build', reply: 'c', calls: 9, input: 90_000, output: 900, ms: 60_000 }),
      call({ who: 'claude', tag: 'claude-code:build', reply: 'c', calls: 0, input: 0, output: 0, outcome: 'again' })
    ])
    const chat = day.keys['chatgpt|chat']!
    expect(chat.lost).toEqual({ stopped: { tokens: 1100, replies: 1 } })
    expect([chat.timed, chat.ms, chat.slowest]).toEqual([2, 3500, 3000])
    expect(day.keys['claude|claude-code:build']!.lost).toEqual({ again: { tokens: 90_900, replies: 1 } })
  })

  it('names every kind of call', () => {
    expect(groupOf('chatgpt', 'role:Optimizer').label).toBe('Roles')
    expect(groupOf('chatgpt', 'guest:workflow').label).toBe('Workflow mapper')
    expect(groupOf('chatgpt', 'kit-merge').label).toBe('Other calls')
    expect(groupOf('claude', 'claude-code').label).toBe('Claude Code chats')
  })

  it("sums a project's cost from its chats, as the whole record's days", () => {
    const today = dayOf(NOW)
    const r = rollUp([
      call({ chat: 'a', tag: 'chat', input: 1000, reply: 'r1', outcome: 'stopped' }),
      call({ chat: 'b', who: 'claude', tag: 'claude-code:build', calls: 4, input: 50_000, cached: 40_000, output: 500, costUsd: 0.5, ms: 9000 }),
      call({ chat: 'c', tag: 'chat', input: 7000 }),
      call({ tag: 'title', input: 300 })
    ])
    // each chat's sums, and none for a call with no chat
    expect(Object.keys(r.chats ?? {}).sort()).toEqual(['a', 'b', 'c'])
    expect(r.chats?.['a']?.keys['chatgpt|chat']?.parts).toEqual({})
    const older = { day: '2026-12-01', r: { hours: {}, keys: { 'chatgpt|chat': r.keys['chatgpt|chat']! } } }
    const p = projectDays([older, { day: today, r }], new Set(['a', 'b']))
    // a day rolled up before chats were kept is left out, and says so
    expect(p.countedFrom).toBe(today)
    const s = fromDays(p.days, 7, NOW)
    expect(s.plans[0]).toMatchObject({ tokens: 1100, lost: { stopped: { tokens: 1100, replies: 1 } } })
    expect(s.plans[1]).toMatchObject({ tokens: 50_500, cached: 40_000, calls: 4, costUsd: 0.5, slowest: 9000 })
    expect(s.plans[0]!.steps.at(-1)!.tokens).toBe(1100)
    // with no earlier day left out, there is nothing to say
    expect(projectDays([{ day: today, r }], new Set(['a'])).countedFrom).toBeUndefined()
    // a chat moved into the project brings its cost
    expect(fromDays(projectDays([{ day: today, r }], new Set(['a', 'b', 'c'])).days, 7, NOW).plans[0]!.tokens).toBe(8200)
  })
})

describe('a project’s runs', () => {
  it('sums each chat with the runs under it, costliest first, removed chats too, by kind of work', () => {
    const at = new Date(2026, 11, 12, 10).getTime()
    const call = (chat: string, tag: string, costUsd: number, ms: number): UsageCall => ({ at, who: 'claude', tag, chat, reply: `${chat}-${tag}`, input: 1000, cached: 900, output: 100, costUsd, ms })
    const day = rollUp([call('a', 'claude-code:build', 2, 60_000), call('a-run', 'claude-code', 1, 30_000), call('b', 'claude-code', 5, 120_000), call('other', 'claude-code', 9, 1)])
    const chats = new Map([
      ['a', { run: 'a', title: 'Chat A' }],
      ['a-run', { run: 'a', title: 'A’s run' }],
      ['b', { run: 'b', title: 'Removed B', removed: true }]
    ])
    const runs = runsOf([{ day: '2026-12-12', r: day }], chats)
    expect(runs.map((r) => [r.title, r.costUsd, r.ms, r.calls, !!r.removed])).toEqual([
      ['Removed B', 5, 120_000, 1, true],
      ['Chat A', 3, 90_000, 2, false]
    ])
    expect(runs[1]!.work.map((w) => w.label).sort()).toEqual(['Build steps', 'Claude Code chats'])
    expect(runs[1]!.cached).toBe(1800)
  })
})

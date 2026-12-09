import { describe, expect, it } from 'vitest'
import { groupOf, summarize } from './usageSummary'
import type { UsageCall } from '../shared/api'

const NOW = new Date(2026, 11, 9, 15, 0).getTime()
const H = 3_600_000
const call = (over: Partial<UsageCall>): UsageCall => ({ at: NOW - H, who: 'chatgpt', tag: 'chat', input: 1000, cached: 0, output: 100, ...over })

describe('usage summary', () => {
  it('groups each plan by what its calls were for, biggest first, per day', () => {
    const s = summarize(
      [
        call({ tag: 'study', input: 5000 }),
        call({ tag: 'chat' }),
        call({ tag: 'check', at: NOW - 30 * H }),
        call({ who: 'claude', tag: 'claude-code:build', calls: 40, input: 900_000, cached: 880_000, costUsd: 3 }),
        call({ tag: 'chat', at: NOW - 9 * 24 * H })
      ],
      7,
      NOW
    )
    const gpt = s.plans[0]!
    expect(gpt.groups.map((g) => [g.label, g.tokens])).toEqual([['Studies', 5100], ['Chats', 1100], ['Overseer checks', 1100]])
    expect(gpt.steps).toHaveLength(7)
    expect(gpt.steps.at(-1)!.tokens).toBe(6200)
    expect(gpt.steps.at(-2)!.tokens).toBe(1100)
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

  it('names every kind of call', () => {
    expect(groupOf('chatgpt', 'role:Optimizer').label).toBe('Roles')
    expect(groupOf('chatgpt', 'guest:workflow').label).toBe('Workflow mapper')
    expect(groupOf('chatgpt', 'kit-merge').label).toBe('Other calls')
    expect(groupOf('claude', 'claude-code').label).toBe('Claude Code chats')
  })
})

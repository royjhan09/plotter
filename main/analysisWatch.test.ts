import { describe, expect, it } from 'vitest'
import { budgetMs, growthMark, measureOver, warningsOf, wholeDaysSince } from './analysisWatch'
import { rollEvents } from './eventSummary'
import type { FeatureUse } from '../shared/api'

const at = (day: string, h = 12): number => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).getTime()

describe('analysis watch', () => {
  it('measures slow frames a week, start-up and caches over the given days only', () => {
    const events = [
      { day: '2026-12-01', r: rollEvents([{ at: 1, kind: 'slow', name: 'chat', n: 20, ms: 90 }, { at: 2, kind: 'start', name: 'window', ms: 3000 }]) },
      { day: '2026-12-02', r: rollEvents([{ at: 3, kind: 'slow', name: 'chat', n: 8, ms: 70 }, { at: 4, kind: 'start', name: 'window', ms: 1000 }, { at: 5, kind: 'disk', name: 'caches', n: 500 }]) },
      { day: '2026-12-03', r: rollEvents([{ at: 6, kind: 'disk', name: 'caches', n: 300 }, { at: 7, kind: 'disk', name: 'caches', n: 100 }]) }
    ]
    expect(measureOver({ kind: 'slow', page: 'chat' }, ['2026-12-02', '2026-12-03'], [], events)).toBe(28)
    expect(measureOver({ kind: 'start' }, ['2026-12-01', '2026-12-02'], [], events)).toBe(2000)
    expect(measureOver({ kind: 'caches' }, ['2026-12-02', '2026-12-03'], [], events)).toBe(100)
    expect(measureOver({ kind: 'start' }, ['2026-12-03'], [], events)).toBeNull()
    expect(measureOver({ kind: 'slow', page: 'chat' }, [], [], events)).toBeNull()
  })
  it('measures after a change over whole days only, the latest up to the span it was predicted over', () => {
    expect(wholeDaysSince(at('2026-12-05', 15), at('2026-12-06', 9), 7)).toEqual([])
    expect(wholeDaysSince(at('2026-12-05', 15), at('2026-12-08', 9), 7)).toEqual(['2026-12-06', '2026-12-07'])
    expect(wholeDaysSince(at('2026-11-01'), at('2026-12-08'), 3)).toEqual(['2026-12-05', '2026-12-06', '2026-12-07'])
  })
  it('reads a budget from its words', () => {
    expect(budgetMs('the first screen within 1 s of launch (warm: 300 ms)')).toBe(1000)
    expect(budgetMs('within 250 ms')).toBe(250)
    expect(budgetMs('fast')).toBeUndefined()
  })
  it('warns of a limit filling before its reset, caches over half the data, an idle feature and a slow start, minus the put away', () => {
    const idle: FeatureUse = { key: 'mapper', on: true, replies: 40, used: 0, tokens: 90_000, opens: 0 }
    const used: FeatureUse = { key: 'lab', on: true, replies: 40, used: 3, tokens: 9000, opens: 2 }
    const input = {
      forecast: [
        { who: 'claude' as const, window: 'five_hour', used: 0.7, ahead: 1.4, fullAt: 100, resetsAt: 200 },
        { who: 'claude' as const, window: 'seven_day', used: 0.2, ahead: 0.5, resetsAt: 900 }
      ],
      disk: { work: 100, caches: 400, tools: 200, other: 5000 },
      features: [idle, used],
      startMs: 1800,
      budget: 1000,
      dismissed: {}
    }
    expect(warningsOf(input).map((w) => w.id)).toEqual(['limit:claude:five_hour', 'caches', 'idle:mapper', 'start'])
    const put = Object.fromEntries(warningsOf(input).map((w) => [w.id, w.mark]))
    expect(warningsOf({ ...input, dismissed: put })).toEqual([])
    // grown by more than 40%: it shows again
    expect(warningsOf({ ...input, disk: { ...input.disk, caches: 600 }, dismissed: put }).map((w) => w.id)).toEqual(['caches'])
    expect(growthMark(400)).not.toBe(growthMark(600))
  })

  it("measures a project's start code, days recorded, and a web app's start-up from its first paint", () => {
    const events = [
      { day: '2026-12-01', r: rollEvents([{ at: 1, kind: 'check', name: 'budget', n: 320 }, { at: 2, kind: 'start', name: 'paint', ms: 800 }]) },
      { day: '2026-12-02', r: rollEvents([]) },
      { day: '2026-12-03', r: rollEvents([{ at: 3, kind: 'check', name: 'budget', n: 240 }]) }
    ]
    const days = ['2026-12-01', '2026-12-02', '2026-12-03']
    expect(measureOver({ kind: 'startCode' }, days, [], events)).toBe(240)
    expect(measureOver({ kind: 'recording' }, days, [], events)).toBe(1)
    expect(measureOver({ kind: 'start' }, days, [], events)).toBe(800)
  })

  it("warns of a project's start code over budget and its slowest page, each project putting away its own", () => {
    const input = { scope: 'project:a', forecast: [], features: [], startCode: { kb: 320, budget: 250 }, slow: [{ name: 'map', frames: 3, worst: 90 }, { name: 'shop', frames: 12, worst: 140 }], dismissed: {} }
    expect(warningsOf(input).map((w) => w.id)).toEqual(['project:a:startCode', 'project:a:slow:shop'])
    const put = { 'project:a:startCode': growthMark(320) }
    expect(warningsOf({ ...input, dismissed: put }).map((w) => w.id)).toEqual(['project:a:slow:shop'])
    // another project's same warning is its own
    expect(warningsOf({ ...input, scope: 'project:b', dismissed: put }).map((w) => w.id)).toContain('project:b:startCode')
    expect(warningsOf({ ...input, startCode: { kb: 200, budget: 250 }, slow: [] })).toEqual([])
  })
})

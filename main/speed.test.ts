import { describe, expect, it } from 'vitest'
import { speedOf } from './speed'
import { rollEvents } from './eventSummary'
import type { UsagePlan } from '../shared/api'

const plan = (who: 'chatgpt' | 'claude', timed: number, ms: number, slowest: number): UsagePlan => ({ who, tokens: 0, cached: 0, calls: 0, groups: [], lost: {}, timed, ms, slowest, steps: [] })

describe('speed', () => {
  it('sums start-up, slow frames by page and reply times, and start-up per day', () => {
    const one = rollEvents([
      { at: 1, kind: 'start', name: 'window', ms: 1200 },
      { at: 2, kind: 'start', name: 'paint', ms: 1500 },
      { at: 3, kind: 'slow', name: 'chat', n: 3, ms: 120 },
      { at: 4, kind: 'slow', name: 'settings:analysis', n: 1, ms: 433 }
    ])
    const two = rollEvents([
      { at: 5, kind: 'start', name: 'window', ms: 800 },
      { at: 6, kind: 'slow', name: 'chat', n: 2, ms: 90 }
    ])
    const s = speedOf([{ day: '2026-12-08', r: one }, { day: '2026-12-09', r: two }], ['2026-12-07', '2026-12-08', '2026-12-09'], [plan('chatgpt', 4, 20_000, 9000), plan('claude', 0, 0, 0)])
    expect(s.window).toEqual({ n: 2, usual: 1000, slowest: 1200 })
    expect(s.paint).toEqual({ n: 1, usual: 1500, slowest: 1500 })
    expect(s.perDay.map((d) => d.ms)).toEqual([0, 1200, 800])
    expect(s.slow).toEqual([
      { name: 'chat', frames: 5, worst: 120 },
      { name: 'settings:analysis', frames: 1, worst: 433 }
    ])
    expect(s.replies).toEqual({ chatgpt: { n: 4, usual: 5000, slowest: 9000 }, claude: { n: 0, usual: 0, slowest: 0 } })
  })
})

import { describe, expect, it } from 'vitest'
import { addDays, rollEvents } from './eventSummary'
import type { EventLine } from './eventSummary'

const at = (h: number): number => new Date(2026, 11, 9, h).getTime()
const ev = (over: Partial<EventLine>): EventLine => ({ at: at(10), kind: 'open', name: 'settings:usage', ...over })

describe('event sums', () => {
  it('counts each kind and name, its time and slowest, failures, and the latest value', () => {
    const day = rollEvents([
      ev({}),
      ev({ at: at(11) }),
      ev({ kind: 'paid', name: 'pixellab', ms: 4000, ok: true }),
      ev({ kind: 'paid', name: 'pixellab', ms: 9000, ok: false }),
      ev({ kind: 'slow', name: 'chat', n: 3, ms: 120 }),
      ev({ kind: 'disk', name: 'chats', n: 500, at: at(12) }),
      ev({ kind: 'disk', name: 'chats', n: 400, at: at(9) })
    ])
    expect(day['open|settings:usage']).toMatchObject({ n: 2, seenAt: at(11) })
    expect(day['paid|pixellab']).toMatchObject({ n: 2, ms: 13000, timed: 2, slowest: 9000, fails: 1 })
    expect(day['slow|chat']).toMatchObject({ sum: 3, slowest: 120 })
    expect(day['disk|chats']).toMatchObject({ last: 500, lastAt: at(12) })
  })

  it('adds days up, a size keeping its latest value', () => {
    const one = rollEvents([ev({ kind: 'disk', name: 'cache', n: 100, at: at(8) }), ev({ kind: 'use', name: 'terminal' })])
    const two = rollEvents([ev({ kind: 'disk', name: 'cache', n: 300, at: at(20) }), ev({ kind: 'use', name: 'terminal' })])
    const all = addDays([one, two])
    expect(all['disk|cache']!.last).toBe(300)
    expect(all['use|terminal']!.n).toBe(2)
    expect(JSON.parse(JSON.stringify(all))).toEqual(all)
  })
})

import { describe, expect, it } from 'vitest'
import { featureUse } from './featureUse'
import { rollEvents } from './eventSummary'
import { DEFAULT_FEATURES, type UsagePart } from '../shared/api'

const part = (name: string, replies: number, used: number | undefined, tokens: number): UsagePart => ({ name, label: name, chars: 100, tokens, replies, ...(used !== undefined ? { used } : {}) })

describe('feature use', () => {
  it('reads each feature from its parts and its events, and lists the pages opened most first', () => {
    const events = rollEvents([
      { at: 1, kind: 'use', name: 'feature:workflow' },
      { at: 5, kind: 'use', name: 'feature:workflow' },
      { at: 2, kind: 'open', name: 'settings:lab' },
      { at: 3, kind: 'open', name: 'market' }
    ])
    const s = featureUse({ ...DEFAULT_FEATURES, python: false }, [part('guests', 40, 3, 9000), part('workflow', 3, 3, 2000), part('canvas', 40, 0, 12000)], events, '2026-12-09')
    const by = Object.fromEntries(s.features.map((f) => [f.key, f]))
    expect(by['mapper']).toMatchObject({ replies: 40, used: 3, tokens: 11000, opens: 2, seenAt: 5 })
    expect(by['canvas']).toMatchObject({ replies: 40, used: 0, tokens: 12000, opens: 0 })
    expect(by['python']!.on).toBe(false)
    expect(s.pages.map((p) => [p.name, p.n])).toEqual([['feature:workflow', 2], ['settings:lab', 1], ['market', 1]])
    expect(s.since).toBe('2026-12-09')
  })
})

import { describe, expect, it } from 'vitest'
import type { ToolRun } from './api'
import { activityOf } from './toolRuns'

const skill = (id: string, name: string): ToolRun => ({ id, kind: 'skill', title: 'Followed a skill', output: name })
const py = (id: string): ToolRun => ({ id, kind: 'python', title: 'Ran Python' })

describe('activityOf', () => {
  it('leaves a lone run as its own card', () => {
    expect(activityOf([skill('a', 'brand')], false)).toBeNull()
    expect(activityOf([skill('a', 'brand'), { id: 'f', kind: 'flow', title: 'Drew the flow' }], false)).toBeNull()
  })

  it('folds runs into one chip per kind with its count', () => {
    const act = activityOf([skill('a', 'design-ui'), skill('b', 'brand'), py('c'), py('d'), skill('e', 'design-copy')], false)!
    expect(act.quiet).toHaveLength(5)
    expect(act.chips).toEqual([
      { kind: 'skill', label: 'Followed 3 skills' },
      { kind: 'python', label: 'Ran Python ×2' }
    ])
  })

  it('names what is being done now while the reply works', () => {
    const act = activityOf([skill('a', 'design-ui'), skill('b', 'brand')], true)!
    expect(act.chips[0]!.label).toBe('Following brand · 2 skills')
    // only the kind that ran last is live
    expect(activityOf([skill('a', 'design-ui'), py('b')], true)!.chips.map((c) => c.label)).toEqual(['Followed design-ui', 'Ran Python'])
  })

  it('keeps runs with pictures or errors out of the row', () => {
    const act = activityOf([py('a'), { ...py('b'), error: 'boom' }, py('c'), { ...py('d'), figures: ['data:'] }], false)!
    expect(act.quiet.map((r) => r.id)).toEqual(['a', 'c'])
  })
})

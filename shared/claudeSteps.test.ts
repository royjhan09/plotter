import { describe, expect, it } from 'vitest'
import { mergeSteps, type ClaudeCodeStep, type ClaudeCodeUpdate } from './api'

/** Main's side, as claudeCode.ts runs it: steps appended (a unique at each), results set in place, a cap. */
function run(cap: number) {
  let steps: ClaudeCodeStep[] = []
  const sent = new WeakSet<ClaudeCodeStep>()
  let at = 1000
  const update = (): ClaudeCodeUpdate['steps'] => {
    const changed = steps.filter((s) => !sent.has(s))
    for (const s of changed) sent.add(s)
    return { first: steps[0]?.at ?? 0, changed, count: steps.length }
  }
  return {
    get steps() {
      return steps
    },
    add(kind: ClaudeCodeStep['kind'], text: string) {
      steps = [...steps, { at: at++, kind, text }].slice(-cap)
      return update()
    },
    result(stepAt: number, out: string) {
      steps = steps.map((s) => (s.at === stepAt ? { ...s, result: { ok: true, out } } : s))
      return update()
    }
  }
}

describe('Claude Code updates carry only what changed', () => {
  it('puts the steps back together, pictures crossing once', () => {
    const main = run(400)
    let window: ClaudeCodeStep[] = []
    let full = 0
    let sent = 0
    const picture = `data:image/png;base64,${'A'.repeat(500_000)}`
    for (let i = 0; i < 60; i++) {
      const updates = [i % 15 === 7 ? main.add('image', picture) : main.add(i % 3 ? 'tool' : 'text', `step ${i}`)]
      if (i % 5 === 4) {
        const open = main.steps.find((s) => s.kind === 'tool' && !s.result)
        if (open) updates.push(main.result(open.at, 'ok '.repeat(200)))
      }
      for (const u of updates) {
        const merged = mergeSteps(window, u)
        expect(merged).not.toBeNull()
        window = merged!
        sent += JSON.stringify(u).length
        full += JSON.stringify(main.steps).length
      }
    }
    expect(window).toEqual(main.steps)
    // 4 pictures of 0.5 MB: resent with every update, over 60 MB in all; each once, about 2 MB
    if (process.env['CC_BYTES']) console.log({ full, sent })
    expect(full).toBeGreaterThan(60_000_000)
    expect(sent).toBeLessThan(2_100_000)
  })

  it('follows the cap as the oldest steps drop off', () => {
    const main = run(5)
    let window: ClaudeCodeStep[] = []
    for (let i = 0; i < 12; i++) window = mergeSteps(window, main.add('tool', `step ${i}`))!
    expect(window).toEqual(main.steps)
    expect(window.map((s) => s.text)).toEqual(['step 7', 'step 8', 'step 9', 'step 10', 'step 11'])
  })

  it('says when an update was missed', () => {
    const main = run(400)
    main.add('text', 'a')
    const missed = main.add('tool', 'b')
    expect(mergeSteps([], missed)).toBeNull()
    expect(mergeSteps([], { first: 0, changed: [], count: 0 })).toEqual([])
  })
})

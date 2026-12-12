import { describe, expect, it } from 'vitest'
import type { Chat, ClaudeCodeStep } from '../shared/api'
import { lines, phaseOf, plain, storyOf, TURN_MOMENTS, turnSteps, withoutFolder } from './runStory'

const step = (at: number, kind: ClaudeCodeStep['kind'], text: string, ok?: boolean): ClaudeCodeStep => ({ at, kind, text, ...(ok === undefined ? {} : { result: { ok, out: '' } }) })

describe('a run told whole', () => {
  it('names what each step was doing', () => {
    expect(['Read src/a.ts', 'Search for "x"', 'Edit src/a.ts', 'Write b.md', 'Run npm test', 'Update its to-do list'].map((t) => phaseOf({ kind: 'tool', text: t }))).toEqual(['read', 'read', 'edit', 'edit', 'run', 'other'])
    expect(phaseOf({ kind: 'image', text: '' })).toBe('look')
    expect(phaseOf({ kind: 'text', text: 'Done.' })).toBe('say')
  })

  it('sums time by kind in order, counts files changed once and keeps whether commands passed', () => {
    const s = turnSteps([step(0, 'tool', 'Read a.ts'), step(10, 'tool', 'Read b.ts'), step(30, 'tool', 'Edit a.ts'), step(40, 'tool', 'Edit a.ts'), step(50, 'tool', 'Run npm test', false), step(80, 'tool', 'Run npm test', true), step(90, 'text', 'Done')], 100)
    expect(s.phases).toEqual([
      { kind: 'read', ms: 30 },
      { kind: 'edit', ms: 20 },
      { kind: 'run', ms: 40 },
      { kind: 'say', ms: 10 }
    ])
    expect(s.counts).toEqual({ read: 2, edit: 2, run: 2, say: 1 })
    expect(s.moments).toEqual([
      { at: 30, kind: 'edit', text: 'a.ts', n: 2 },
      { at: 50, kind: 'run', text: 'npm test', ok: false },
      { at: 80, kind: 'run', text: 'npm test', ok: true }
    ])
  })

  it('keeps failed commands first past the cap, shown in time order', () => {
    const many = Array.from({ length: TURN_MOMENTS + 10 }, (_, i) => step(i, 'tool', `Run step ${i}`, i !== TURN_MOMENTS + 5))
    const s = turnSteps(many, 1000)
    expect(s.moments).toHaveLength(TURN_MOMENTS)
    expect(s.moments.some((m) => m.ok === false)).toBe(true)
    expect(s.moments.map((m) => m.at)).toEqual([...s.moments.map((m) => m.at)].sort((a, b) => a - b))
  })

  it('tells the goal, the result and each turn, a build step by its name and verdict', () => {
    const chat: Chat = {
      id: 'c1',
      title: 'Tip calculator',
      model: '',
      createdAt: 0,
      updatedAt: 0,
      messages: [
        { id: 'u1', role: 'user', text: 'Make a **tip** calculator', at: 1 },
        { id: 'a1', role: 'assistant', text: 'Planned in `3` steps', at: 9, cc: { state: 'done', steps: [step(2, 'tool', 'Read README.md')], startedAt: 1, endedAt: 9, usage: { calls: 3, input: 10, cached: 5, output: 1, costUsd: 0.2 } } },
        { id: 'u2', role: 'user', text: 'brief…', step: { n: 1, of: 3, label: 'Bill input' }, at: 10 },
        { id: 'a2', role: 'assistant', text: 'Could not finish', blocked: 'Needs Node installed', at: 30, cc: { state: 'done', steps: [], startedAt: 10, endedAt: 30 } }
      ]
    }
    const s = storyOf(chat, [], (label) => (label === 'Bill input' ? { verdict: 'not_yet', why: 'No input yet', at: 31 } : undefined))
    expect(s.goal).toBe('Make a tip calculator')
    expect(s.result).toEqual({ answer: 'Needs Node installed', state: 'blocked' })
    expect(s.turns.map((t) => [t.ask, t.ms, t.costUsd, t.check?.verdict])).toEqual([
      ['Make a tip calculator', 8, 0.2, undefined],
      ['Step 1 of 3: Bill input', 20, undefined, 'not_yet']
    ])
    expect(s.turns[0]!.answer).toBe('Planned in 3 steps')
  })

  it('drops Markdown marks from prose', () => {
    expect(plain('## Done\n- **Bold** and `code` and [a link](http://x)')).toBe('Done\nBold and code and a link')
  })
  it('keeps a goal’s shape: paragraphs as lines, list items marked', () => {
    expect(lines('Make these three changes:\n\n1. **Softer hit.** Scale damage.\n2. **Harder hits.**\n\n```js\nx\n```\nThen commit.', 500)).toBe('Make these three changes:\n- Softer hit. Scale damage.\n- Harder hits.\nThen commit.')
    expect(lines('One.\nTwo is long', 8)).toBe('One.')
    expect(lines('**1. Softer hit:** already there', 100)).toBe('- Softer hit: already there')
  })

  it('drops the project folder from commands however it is written', () => {
    const f = ['C:\\Coding\\lab-a']
    expect(withoutFolder('cd C:/Coding/lab-a/dist/app; grep -n x a.js', f)).toBe('grep -n x a.js')
    expect(withoutFolder('cd C:/Coding/lab-a && node lab/check.mjs', f)).toBe('node lab/check.mjs')
    expect(withoutFolder('ls /c/Coding/lab-a/lab C:\\Coding\\lab-a\\dist', f)).toBe('ls lab dist')
    expect(withoutFolder('git -C C:/Coding/lab-a log --oneline', f)).toBe('git log --oneline')
  })
})

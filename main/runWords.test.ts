import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' } }))
const { wordsBrief, wordsOf, WORDS_POINTS } = await import('./runWords')
import type { RunStory } from '../shared/api'

const story: RunStory = {
  chatId: 'c',
  title: 'B3',
  goal: 'Add an easier AI:\n- Reacts 1.5x slower.\n- Dodges half as often.',
  result: { answer: 'There is now an EASY tier.', state: 'done' },
  turns: [
    {
      at: 1,
      ask: 'Add an easier AI',
      answer: '',
      state: 'done',
      ms: 1,
      check: { verdict: 'not_yet', why: 'Dodges too often' },
      phases: [],
      counts: {},
      moments: [
        { at: 1, kind: 'run', text: 'node lab/check.mjs', ok: true },
        { at: 2, kind: 'run', text: 'grep -n T1 core.js', ok: false },
        { at: 3, kind: 'edit', text: 'data.js' }
      ]
    }
  ]
}

describe('a run in plain words', () => {
  it('briefs the model with the ask, the report, the verdict and failed checks, never the steps', () => {
    const b = wordsBrief(story)
    expect(b).toContain('ASKED:\nAdd an easier AI:\n- Reacts 1.5x slower.')
    expect(b).toContain('ITS REPORT (done):\nThere is now an EASY tier.')
    expect(b).toContain('reviewer: not_yet (Dodges too often)')
    expect(b).toContain('1 passed, 1 failed (grep -n T1 core.js)')
    expect(b).not.toContain('data.js')
  })

  it('keeps only a whole answer, its points cleaned and capped', () => {
    expect(wordsOf({ asked: 'x' }, 1)).toBeNull()
    const w = wordsOf({ asked: 'Make the AI easier.', outcome: 'Slower, but still dodges too often.', points: [...Array(9)].map((_, i) => ({ asked: `p${i}`, status: i ? 'met' : 'maybe', why: 'w', basis: 'guess' })) }, 7)
    expect(w?.for).toBe(7)
    expect(w?.points).toHaveLength(WORDS_POINTS)
    expect(w?.points[0]).toEqual({ asked: 'p0', status: 'unclear', why: 'w', basis: 'own_word' })
  })
})

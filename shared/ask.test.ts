import { describe, expect, it } from 'vitest'
import { answerText, parseAsk, readAnswer } from './ask'

const src = JSON.stringify({
  questions: [
    { q: 'Mood?', options: [{ label: 'Sleepy boarding house', note: 'soft and cosy' }, { label: 'Busy cat café' }], pick: 0 },
    { q: 'Difficulty', options: ['Gentle start', 'Hard from level 1', 'Endless'], pick: 7 },
    { q: 'Only one option', options: ['Lonely'] }
  ]
})

describe('ask cards', () => {
  it('reads the questions, dropping ones with too few options and picks out of range', () => {
    const qs = parseAsk(src)!
    expect(qs).toHaveLength(2)
    expect(qs[0]).toEqual({ q: 'Mood', options: [{ label: 'Sleepy boarding house', note: 'soft and cosy' }, { label: 'Busy cat café' }], pick: 0 })
    expect(qs[1]!.pick).toBeUndefined()
    expect(parseAsk('not json')).toBeNull()
    expect(parseAsk('[]')).toBeNull()
  })

  it('sends a line per answer and reads the picks back from it', () => {
    const qs = parseAsk(src)!
    const text = answerText(qs, [0, 2], 'Make the cats fat.')
    expect(text).toBe('Mood: Sleepy boarding house\nDifficulty: Endless\n\nMake the cats fat.')
    expect(readAnswer(qs, text)).toEqual({ picks: [0, 2], said: 'Make the cats fat.' })
    expect(readAnswer(qs, 'Whatever you think')).toEqual({ picks: [null, null], said: 'Whatever you think' })
  })
})

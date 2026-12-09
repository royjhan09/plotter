import { describe, expect, it } from 'vitest'
import { clip } from './skillsChat'

describe('clip', () => {
  it('keeps a short description as it is, with its spaces evened', () => {
    expect(clip('Check  links\nin docs.')).toBe('Check links in docs.')
  })
  it('ends a long one at its last sentence, else at a word', () => {
    expect(clip('First sentence here. Second one runs on and on past the end', 30)).toBe('First sentence here.')
    expect(clip('one two three four five six seven eight nine', 20)).toBe('one two three four…')
  })
})

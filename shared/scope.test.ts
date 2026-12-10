import { describe, expect, it } from 'vitest'
import { cleanScope, fitsScope, scopeLine, scopeSet } from './scope'

describe('fitsScope', () => {
  it('keeps what is for no scope in particular, and everything while nothing is said', () => {
    expect(fitsScope(undefined, { who: 'me' })).toBe(true)
    expect(fitsScope(['public', 'paid'], undefined)).toBe(true)
  })

  it('rules out what the scope says no to, and keeps it while that answer is not given', () => {
    expect(fitsScope(['known', 'public'], { who: 'me' })).toBe(false)
    expect(fitsScope(['known', 'public'], { who: 'known' })).toBe(true)
    expect(fitsScope(['metered'], { who: 'me' })).toBe(true)
    expect(fitsScope(['metered'], { metered: false })).toBe(false)
    expect(fitsScope(['paid'], { money: 'free' })).toBe(false)
  })

  it('fits when any of its tags holds (a privacy page: accounts, or anyone)', () => {
    expect(fitsScope(['accounts', 'public'], { who: 'me', data: 'accounts' })).toBe(true)
    expect(fitsScope(['accounts', 'public'], { who: 'me', data: 'device' })).toBe(false)
  })
})

describe('the scope as said', () => {
  it('keeps only known answers and a few short out-of-scope lines', () => {
    expect(cleanScope({ who: 'family', money: 'free', out: [' no phone ', 'no phone', ''] })).toEqual({ money: 'free', out: ['no phone'] })
    expect(cleanScope({ guessed: true })).toBeNull()
  })

  it('is set only when every answer is given and not a guess', () => {
    const all = { who: 'me', money: 'free', metered: false, data: 'none' } as const
    expect(scopeSet(all)).toBe(true)
    expect(scopeSet({ ...all, guessed: true })).toBe(false)
    expect(scopeSet({ who: 'me' })).toBe(false)
  })

  it('reads as one line for the model, with its platforms and what is not said yet', () => {
    expect(scopeLine({ who: 'known', money: 'free', out: ['a phone version'] }, ['desktop', 'app'])).toBe('Scope: people I know · desktop · free · out of scope: a phone version (not said yet: metered, data)')
    expect(scopeLine(undefined)).toBe('')
  })
})

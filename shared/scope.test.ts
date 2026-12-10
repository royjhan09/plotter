import { describe, expect, it } from 'vitest'
import { cleanScope, fitsScope, oldScope, scopeLine, scopeSet } from './scope'

describe('fitsScope', () => {
  it('keeps what is for no scope in particular, and everything while nothing is said', () => {
    expect(fitsScope(undefined, { who: 'me' })).toBe(true)
    expect(fitsScope(['public', 'paid'], undefined)).toBe(true)
  })

  it('maps the answers to tags: anything people pay for is paid, not decided rules nothing out', () => {
    expect(fitsScope(['known', 'public'], { who: 'me' })).toBe(false)
    expect(fitsScope(['known', 'public'], { who: 'known' })).toBe(true)
    expect(fitsScope(['paid'], { pay: 'free' })).toBe(false)
    expect(fitsScope(['paid'], { pay: 'subscription' })).toBe(true)
    expect(fitsScope(['paid'], { pay: 'undecided' })).toBe(true)
    expect(fitsScope(['business', 'public'], { purpose: 'fun', who: 'me' })).toBe(false)
    expect(fitsScope(['accounts'], { signIn: false })).toBe(false)
  })

  it('takes metered from what was found in the code, never from an answer', () => {
    expect(fitsScope(['metered'], { who: 'me' })).toBe(true)
    expect(fitsScope(['metered'], { who: 'me', metered: false })).toBe(false)
    expect(fitsScope(['metered'], { who: 'me', metered: true })).toBe(true)
  })
})

describe('the scope as said', () => {
  it('keeps only known answers and a few short out-of-scope lines', () => {
    expect(cleanScope({ who: 'family', pay: 'free', out: [' no phone ', 'no phone', ''] })).toEqual({ pay: 'free', out: ['no phone'] })
    expect(cleanScope({ out: [] })).toBeNull()
  })

  it('converts a scope saved before these questions', () => {
    const old = { who: 'me', money: 'they-pay', metered: true, data: 'accounts', guessed: true }
    expect(oldScope(old)).toBe(true)
    expect(cleanScope(old)).toEqual({ who: 'me', pay: 'undecided', signIn: true })
    expect(cleanScope({ money: 'free', data: 'device' })).toEqual({ pay: 'free', signIn: false })
    expect(oldScope({ who: 'me', pay: 'free' })).toBe(false)
  })

  it('is set once who uses it and how people pay are given', () => {
    expect(scopeSet({ who: 'me', pay: 'free' })).toBe(true)
    expect(scopeSet({ who: 'me' })).toBe(false)
  })

  it('reads as one line for the model, with its platforms', () => {
    expect(scopeLine({ purpose: 'business', who: 'public', pay: 'subscription', signIn: true, out: ['a phone version'] }, ['desktop', 'app'])).toBe('Scope: business · anyone · desktop · subscription · people sign in · out of scope: a phone version')
    expect(scopeLine({ who: 'known', pay: 'undecided' })).toBe('Scope: friends & family · how people pay not decided')
    expect(scopeLine(undefined)).toBe('')
  })
})

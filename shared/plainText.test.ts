import { describe, expect, it } from 'vitest'
import { plainOf } from './plainText'

describe('plainOf', () => {
  it('reads a reply without its Markdown marks', () => {
    const md = '## Plan\n\nSome **bold**, *slanted* and `code`, with [a link](https://x.dev).\n\n- one\n- two\n\n> quoted\n\nAfter __that__.'
    expect(plainOf(md)).toBe('Plan\n\nSome bold, slanted and code, with a link.\n\n• one\n• two\n\nquoted\n\nAfter that.')
  })
  it('leaves fenced blocks, closed or still streaming, for the renderer', () => {
    expect(plainOf('Before\n\n```js\nlet a = 1\n```\n\nAfter')).toBe('Before\n\nAfter')
    expect(plainOf('Before\n\n```html\n<div>')).toBe('Before')
  })
  it('keeps maths, sums and lone stars as they are', () => {
    expect(plainOf('2 * 3 = 6 and $30 for 5*')).toBe('2 * 3 = 6 and $30 for 5*')
  })
})

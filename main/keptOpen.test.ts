import { describe, expect, it } from 'vitest'
import { keepOpen, keepSearching, markUse, tokensOf, usedBefore, usedIt } from './keptOpen'
import type { LocalTool } from './openai'

const card = { kind: 'skill' as const, title: 'Followed a skill', output: 'learn-from-source' }
const user = { role: 'user' }

describe('kept-open skills', () => {
  /** A reply of one call of this many input tokens, which opened or used the skill or not. */
  const reply = (input: number, used = false) => ({ role: 'assistant', toolRuns: used ? [card] : [], usage: { calls: 1, input } })
  const keeps = (messages: ReturnType<typeof reply>[], cost: number): boolean => keepOpen(messages.flatMap((m) => [user, m]), usedIt('learn-from-source'), cost)

  it('lists every skill the chat used, newest first, each once', () => {
    const run = (output: string) => ({ ...card, output })
    const msgs = [user, { role: 'assistant', toolRuns: [run('a')] }, user, { role: 'assistant', toolRuns: [run('b'), run('a')] }, user, { role: 'assistant', toolRuns: [run('c')] }]
    expect(usedBefore(msgs)).toEqual(['c', 'b', 'a'])
  })

  it('keep a big skill only while opening it again would cost more: soon let go in a short chat, kept in a long one', () => {
    // about 1.5k tokens a round (a study method's text and its tools)
    expect(keeps([reply(5000, true)], 1500)).toBe(true)
    expect(keeps([reply(5000, true), reply(5000), reply(5000)], 1500)).toBe(false)
    expect(keeps([reply(30000, true), reply(30000), reply(30000)], 1500)).toBe(true)
  })

  it('keep a small skill cheaply, until its use fades', () => {
    expect(keeps([reply(5000, true), reply(5000), reply(5000)], 200)).toBe(true)
    expect(keeps([reply(5000, true), ...Array.from({ length: 6 }, () => reply(5000))], 200)).toBe(false)
  })

  it('stay open while in steady use, however long ago they were opened', () => {
    const steady = [reply(5000, true), ...Array.from({ length: 8 }, (_, i) => reply(5000, i % 2 === 1))]
    expect(keeps(steady, 1500)).toBe(true)
  })

  it('cost their text and their tools', () => {
    const tool: LocalTool = { name: 'look', description: 'Looks.', parameters: { type: 'object' }, label: () => '', run: async () => ({ output: '' }) }
    expect(tokensOf('x'.repeat(400), [tool])).toBe((400 + 4 + 6 + 17) / 4)
  })

  it("show the skill's card again on the first call of its own tools in a reply, once", async () => {
    const tool: LocalTool = { name: 'library_keep', description: '', parameters: {}, label: () => '', run: async () => ({ output: 'ok', run: { kind: 'kit', title: 'Kept' } }) }
    const [t] = markUse([tool], card)
    const signal = new AbortController().signal
    expect(await t!.run({}, signal)).toEqual({ output: 'ok', run: { kind: 'kit', title: 'Kept' }, alsoRun: card })
    expect(await t!.run({}, signal)).toEqual({ output: 'ok', run: { kind: 'kit', title: 'Kept' } })
  })
})

describe('web search kept on', () => {
  const searched = (input: number, calls: number) => ({ role: 'assistant', sources: [{ url: 'https://example.com', title: 'example.com' }], usage: { calls, input } })
  const plain = (input: number) => ({ role: 'assistant', usage: { calls: 1, input } })
  it('stays off in a chat that never searched', () => {
    expect(keepSearching([user, plain(5000), user, plain(6000)])).toBe(false)
  })
  it('stays on right after a search: opening it again would cost a whole round', () => {
    expect(keepSearching([user, searched(20500, 2)])).toBe(true)
  })
  it('lets go after a reply without one in a short chat, where opening it again is cheap', () => {
    expect(keepSearching([user, searched(20500, 2), user, plain(9000)])).toBe(false)
  })
  it('keeps it in a long chat, where opening it again would cost a big round', () => {
    expect(keepSearching([user, searched(60000, 2), user, plain(30000)])).toBe(true)
  })
  it('lets a search long ago fade, however long the chat', () => {
    expect(keepSearching([user, searched(60000, 2), user, plain(30000), user, plain(31000), user, plain(32000)])).toBe(false)
  })
})

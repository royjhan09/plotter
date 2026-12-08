import { describe, expect, it } from 'vitest'
import { keepSearching, markUse, openedRecently } from './keptOpen'
import type { LocalTool } from './openai'

const card = { kind: 'skill' as const, title: 'Followed a skill', output: 'learn-from-source' }
const reply = (used = false) => ({ role: 'assistant', toolRuns: used ? [card] : [] })
const user = { role: 'user' }

describe('kept-open skills', () => {
  it('stay open for 4 replies after the last one that opened or used them', () => {
    const opened = [user, reply(true), user, reply(), user, reply(), user, reply()]
    expect(openedRecently(opened)).toEqual(['learn-from-source'])
    expect(openedRecently([...opened, user, reply()])).toEqual([])
    // used again in the 4th reply: open for 4 more from there
    const used = [user, reply(true), user, reply(), user, reply(), user, reply(true), user, reply(), user, reply(), user, reply()]
    expect(openedRecently(used)).toEqual(['learn-from-source'])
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

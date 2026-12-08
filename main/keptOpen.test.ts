import { describe, expect, it } from 'vitest'
import { markUse, openedRecently, searchedRecently } from './keptOpen'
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
  it('while one of the last 4 replies searched (cited sources)', () => {
    const searched = { role: 'assistant', sources: [{ url: 'https://example.com', title: 'example.com' }] }
    const plain = { role: 'assistant' }
    expect(searchedRecently([user, plain, user, plain])).toBe(false)
    expect(searchedRecently([user, searched, user, plain, user, plain, user, plain])).toBe(true)
    expect(searchedRecently([user, searched, user, plain, user, plain, user, plain, user, plain])).toBe(false)
  })
})

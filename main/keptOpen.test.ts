import { describe, expect, it } from 'vitest'
import { markUse, openedRecently } from './keptOpen'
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

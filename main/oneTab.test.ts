import { describe, expect, it } from 'vitest'
import type { LocalTool } from './openai'
import { oneNewTab } from './oneTab'

/** A pane whose browser_open opens a tab when asked for a new one (it comes to the front), else loads in the front tab. */
function pane(): { tabs: string[]; front: string; open: LocalTool; asked: boolean[] } {
  const p = { tabs: ['yours'], front: 'yours', asked: [] as boolean[], open: undefined as unknown as LocalTool }
  p.open = {
    name: 'browser_open',
    description: '',
    parameters: {},
    label: () => 'Opening a page',
    run: async (args) => {
      p.asked.push(!!args['new_tab'])
      if (args['new_tab']) {
        p.front = `tab${p.tabs.length}`
        p.tabs.push(p.front)
      }
      return { output: 'Page: …' }
    }
  }
  return p
}
const noSignal = new AbortController().signal

describe('pages a reply reads', () => {
  it('open one new tab and load the rest in it, never in the user’s tab', async () => {
    const p = pane()
    const open = oneNewTab(() => p.front)(p.open)
    for (const url of ['a', 'b', 'c', 'd']) await open.run({ url }, noSignal)
    expect(p.tabs).toEqual(['yours', 'tab1'])
    expect(p.asked).toEqual([true, false, false, false])
  })
  it('open a new tab again once the user brought another tab to the front', async () => {
    const p = pane()
    const open = oneNewTab(() => p.front)(p.open)
    await open.run({ url: 'a' }, noSignal)
    p.front = 'yours'
    await open.run({ url: 'b' }, noSignal)
    expect(p.tabs).toEqual(['yours', 'tab1', 'tab2'])
  })
  it('never take the model’s word to open over the tab in front', async () => {
    const p = pane()
    await oneNewTab(() => p.front)(p.open).run({ url: 'a', new_tab: false }, noSignal)
    expect(p.tabs).toEqual(['yours', 'tab1'])
  })
  it('a new reply opens its own tab', async () => {
    const p = pane()
    await oneNewTab(() => p.front)(p.open).run({ url: 'a' }, noSignal)
    await oneNewTab(() => p.front)(p.open).run({ url: 'b' }, noSignal)
    expect(p.tabs).toEqual(['yours', 'tab1', 'tab2'])
  })
})

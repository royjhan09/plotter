import { describe, expect, it, vi } from 'vitest'
import type { MarketTool, PluginInfo } from '../shared/api'

// the Market and plugins as stored: two plugins (one switched off) and tools of their own and loose ones
const tool = (id: string, name: string): MarketTool => ({ id, name, description: `${name} tool`, kind: 'api', connected: true, addedAt: 0 }) as unknown as MarketTool
const tools = [tool('t1', 'Notes'), tool('t2', 'Weather'), tool('t3', 'Sound'), tool('t4', 'Maps')]
const plugin = (over: Partial<PluginInfo>): PluginInfo => ({ id: 'p', name: 'P', description: '', examples: [], toolIds: [], skillIds: [], source: 'you', addedAt: 0, ...over })
const plugins = [
  plugin({ id: 'p1', name: 'Game recovery', description: 'Recover a project from its export', toolIds: ['t1'], skillIds: ['s1'], guide: 'Ask for the export first.', addedAt: 2 }),
  plugin({ id: 'p2', name: 'Sound kit', toolIds: ['t3'], enabled: false, addedAt: 3 }),
  plugin({ id: 'p3', name: 'Empty', addedAt: 4 })
]
const listed: (string[] | undefined)[] = []
vi.mock('@private/main/market', () => ({
  listMarket: () => tools,
  connectedFunctions: async (only?: string[]) => {
    listed.push(only)
    const picked = tools.filter((t) => !only || only.includes(t.id))
    return { functions: picked.map((t) => ({ key: `tool_${t.name.toLowerCase()}`, tool: t, risk: 'read', description: t.description, parameters: {}, call: async () => ({ text: 'ok', figures: [], isError: false }) })), tools: picked, unavailable: [] }
  }
}))
vi.mock('@private/main/approvals', () => ({ approveCall: async () => true }))
vi.mock('@private/main/plugins', () => ({
  listPlugins: () => plugins,
  pluginGuide: (p: PluginInfo) => `# Plugin: ${p.name}\n${p.guide ?? ''}`,
  pluginPieces: () => ({ tools: new Set(['t1', 't3']), skills: new Set(['s1']), offTools: new Set(['t3']), offSkills: new Set() })
}))

const { marketCapability, pluginCapabilities } = await import('./marketChat')

describe('plugins reach a reply as one unit', () => {
  it('offers each plugin that is on and has something as one line, newest first', () => {
    const caps = pluginCapabilities()
    expect(caps.map((c) => c.name)).toEqual(['plugin_game_recovery'])
    expect(caps[0]!.brief).toContain('Recover a project from its export')
    expect(caps[0]!.card).toBe('Game recovery')
  })

  it('connects its tools only when it is opened, with its guide', async () => {
    listed.length = 0
    const [cap] = pluginCapabilities()
    expect(listed).toEqual([])
    const got = await cap!.load!()
    expect(listed).toEqual([['t1']])
    expect(got.guide).toContain('Ask for the export first.')
    expect(got.tools.map((t) => t.name)).toEqual(['tool_notes'])
  })

  it("leaves plugins' tools and switched-off ones out of the market's line, and connects nothing until opened", async () => {
    listed.length = 0
    const m = marketCapability(undefined, new Set(['t1', 't3']))!
    expect(m.brief).toContain('Weather, Maps')
    expect(m.brief).not.toContain('Notes')
    expect(m.brief).not.toContain('Sound')
    expect(listed).toEqual([])
    await m.load!()
    expect(listed).toEqual([['t2', 't4']])
  })

  it("gives a role only its own tools, a plugin's included, never a switched-off one", () => {
    expect(marketCapability(['t1', 't3'])!.brief).toContain('(Notes)')
    expect(marketCapability(['t3'])).toBeNull()
  })
})

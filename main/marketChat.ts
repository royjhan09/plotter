import type { ToolRun } from '../shared/api'
import type { LocalTool } from './openai'
import { connectedFunctions, listMarket } from '@private/main/market'
import { approveCall } from '@private/main/approvals'
import { listPlugins, pluginGuide, pluginPieces } from '@private/main/plugins'
import type { Capability } from './assistant'

/**
 * Hands the tools connected in the Market to a ChatGPT reply, as function tools (public: it is part of how
 * Plotter uses ChatGPT). The Market itself, where tools are registered and stored, is private.
 */
/** The Market tools a chat gets: every connected one, or only a role's own (by tool id). */
export async function marketTools(only?: string[]): Promise<{ tools: LocalTool[]; instructions: string }> {
  const { functions, tools: connected, unavailable } = await connectedFunctions(only)
  if (!connected.length) return { tools: [], instructions: '' }
  const used = new Set<string>()
  const unique = (n: string): string => {
    const clean = (s: string): string => s.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
    let name = clean(n)
    for (let i = 2; used.has(name); i++) name = clean(`${n.slice(0, 60)}_${i}`)
    used.add(name)
    return name
  }
  const card = (toolName: string, args: Record<string, unknown>, out: { text: string; figures: string[] }, error?: string): Omit<ToolRun, 'id'> => ({
    kind: 'market',
    title: error === 'Not allowed' ? `${toolName}: not allowed` : error ? `${toolName} failed` : `Used ${toolName}`,
    code: Object.keys(args).length ? JSON.stringify(args, null, 2) : undefined,
    output: error ? undefined : out.text.slice(0, 4000),
    error,
    figures: out.figures.length ? out.figures : undefined
  })
  const tools: LocalTool[] = functions.map((f) => ({
    name: unique(f.key),
    description: f.description,
    parameters: f.parameters,
    label: () => `Using ${f.tool.name}…`,
    run: async (args, signal) => {
      try {
        // the tool's approval level (Market): ask before calls it does not allow freely
        const ok = await approveCall(f.approval, f.risk, { who: 'ChatGPT', tool: f.tool.name, what: f.description.slice(0, 160), args: JSON.stringify(args, null, 2).slice(0, 2000) }, signal)
        if (!ok) return { output: 'The user did not allow this call.', run: card(f.tool.name, args, { text: '', figures: [] }, 'Not allowed') }
        const out = await f.call(args, signal)
        return { output: out.text || '(no output)', run: card(f.tool.name, args, out, out.isError ? out.text.slice(0, 600) : undefined) }
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e)
        return { output: `The tool could not be reached: ${why}`, run: card(f.tool.name, args, { text: '', figures: [] }, why) }
      }
    }
  }))
  const names = connected.map((t) => `${t.name} (${t.description.slice(0, 140)})`).join('; ')
  const notes = unavailable.map((u) => `${u.name} is connected but could not be reached right now (${u.why}); say so if the user asks for it.`)
  return {
    tools,
    instructions: `The user connected their own tools from Plotter's market: ${names}. Use them whenever a request matches what a tool does, instead of doing the work yourself. An image a tool returns is shown to the user automatically; don't paste it.${notes.length ? ' ' + notes.join(' ') : ''}`
  }
}

/** The card a reply keeps when it opens a plugin (so it stays open for the next few replies). */
export const PLUGIN_OPENED = 'Used a plugin'
/** Plugins offered by a line each, newest first (the list grows with the user's plugins). */
const PLUGIN_LINES = 30

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'plugin'

/**
 * The market's tools a reply can open (every connected one, or only a role's own, without those that come with a
 * plugin): one line naming them; the servers are connected and their tools listed only when a reply opens it.
 */
export function marketCapability(only?: string[], skip?: Set<string>): Capability | null {
  const off = pluginPieces().offTools
  const tools = listMarket().filter((t) => t.connected && !off.has(t.id) && (!only || only.includes(t.id)) && !skip?.has(t.id))
  if (!tools.length) return null
  const ids = tools.map((t) => t.id)
  return {
    name: 'market_tools',
    brief: `tools the user added from Plotter's market (${tools.map((t) => t.name).join(', ')}): open it when a request matches what one does`,
    load: async () => {
      const m = await marketTools(ids)
      return { guide: m.instructions || 'None of these tools could be reached right now: say so if the user asks for one.', tools: m.tools }
    }
  }
}

/** Each plugin that is on, as one line: opened, its guide, skills, roles, workflows and tools (its servers connected then). */
export function pluginCapabilities(): Capability[] {
  const used = new Set<string>()
  return listPlugins()
    .filter((p) => p.enabled !== false && (p.toolIds.length || p.skillIds.length || p.guide || p.workflowIds?.length || p.roleIds?.length))
    .sort((a, b) => b.addedAt - a.addedAt)
    .slice(0, PLUGIN_LINES)
    .map((p) => {
      let name = `plugin_${slug(p.name)}`
      for (let i = 2; used.has(name); i++) name = `plugin_${slug(p.name)}_${i}`
      used.add(name)
      return {
        name,
        brief: `the user's plugin "${p.name}"${p.description ? ` (${p.description.slice(0, 160)})` : ''}: open it when a request matches what it does`,
        label: `Opening ${p.name}…`,
        card: p.name,
        load: async () => {
          const m = p.toolIds.length ? await marketTools(p.toolIds) : { tools: [], instructions: '' }
          return { guide: [pluginGuide(p), m.instructions].filter(Boolean).join('\n\n'), tools: m.tools }
        }
      }
    })
}

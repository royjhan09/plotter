import type { CatalogEntry, PluginCall, PluginDetailsPatch, PluginInfo, PopularService, ServerDetails } from '../../shared/api'

/** Public stand-in for plugins (in Plotter's private folder): none in this build. */
export const PLUGINS = false
const OFF = 'Plugins are not part of this build.'

export const listPlugins = (): PluginInfo[] => []
export function savePlugin(_p: Omit<PluginInfo, 'id' | 'addedAt' | 'source'> & { id?: string }, _source?: PluginInfo['source']): PluginInfo[] {
  throw new Error(OFF)
}
export const removePlugin = (_id: string): PluginInfo[] => []
export const setPluginIcon = (_id: string, _icon: string | null): PluginInfo[] => []
export const editPlugin = (_id: string, _patch: PluginDetailsPatch): PluginInfo[] => []
export const setPluginEnabled = (_id: string, _on: boolean): PluginInfo[] => []
export const pluginGuide = (_p: PluginInfo, _forClaude?: boolean): string => ''
export const pluginPieces = (): { tools: Set<string>; skills: Set<string>; offTools: Set<string>; offSkills: Set<string> } => ({ tools: new Set(), skills: new Set(), offTools: new Set(), offSkills: new Set() })
export function uploadPlugin(_input: { zip?: string; files?: { path: string; base64: string }[] }): PluginInfo[] {
  throw new Error(OFF)
}
export const catalog = (): CatalogEntry[] => []
export function addFromCatalog(_kind: 'skill' | 'plugin', _id: string): void {
  throw new Error(OFF)
}
export const popular = (): PopularService[] => []
export function addPopular(_id: string, _key?: string): string {
  throw new Error(OFF)
}
export const popularIcons = async (): Promise<Record<string, string>> => ({})
export const serverDetails = async (_t: { popularId?: string; toolId?: string }, _refresh?: boolean): Promise<ServerDetails> => ({ tools: [], skills: [], prompts: [], at: 0 })
export const serverSkill = async (_t: { popularId?: string; toolId?: string }, _uri: string): Promise<string> => ''
export const callPlugin = async (_id: string, _call: PluginCall): Promise<unknown> => {
  throw new Error(OFF)
}
export const pluginFile = (_id: string, _path: string): { body: Buffer; type: string } | undefined => undefined

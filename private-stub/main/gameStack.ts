import type { FoundTool, GameToolState, ProjectKind, ProjectTool } from '../../shared/api'

/** Public stand-in for making tools (private add-on): switched off. */

export const toolSet = async (_projectId: string): Promise<{ folder: string | null; kinds: ProjectKind[]; tools: ProjectTool[] }> => ({ folder: null, kinds: [], tools: [] })
export const useTool = async (_projectId: string, _toolId: string, _on: boolean): Promise<ProjectTool[]> => {
  throw new Error('Making tools are part of the private add-ons.')
}
export const gameTools = async (): Promise<GameToolState[]> => []
export const toolKey = (_id: string): string | null => null
export const saveToolKey = (_id: string, _key: string | null): void => {
  throw new Error('Making tools are part of the private add-ons.')
}
export const toolIcons = async (): Promise<Record<string, string>> => ({})
export const dismissAsk = async (_projectId: string, _toolId: string): Promise<ProjectTool[]> => []
export const waitingOn = async (_projectId: string): Promise<string[]> => []
export const foundTools = (): FoundTool[] => []
export const findTools = async (_ask: string, _group: string): Promise<FoundTool[]> => []
export const keepFoundTool = async (_tool: never, _projectId?: string): Promise<FoundTool[]> => {
  throw new Error('Making tools are part of the private add-ons.')
}
export const forgetFoundTool = (_id: string): FoundTool[] => []
export const STACK_GUIDE = ''
export const stackChatTools = (_chatId: string | undefined): import('../../main/openai').LocalTool[] => []
export const stackNow = (_chatId: string | undefined): string => ''
export const godotPath = async (): Promise<string | null> => null

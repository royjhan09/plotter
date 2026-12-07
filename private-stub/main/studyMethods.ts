import type { LocalTool } from '../../main/openai'

/** Public stand-in for a study method's own tools (in Plotter's private folder): none. */
export const methodTools = (_method: string): LocalTool[] => []

import type { Part, PartUse, ProjectKind } from '../../shared/api'

/** Public stand-in for the parts library (in Plotter's private folder): empty. */
export const listParts = (): { parts: Part[]; uses: PartUse[] } => ({ parts: [], uses: [] })
export const partFiles = (_id: string): { path: string; text: string }[] => []
export const removePart = (_id: string): void => {}
export const partsBrief = (_kinds: ProjectKind[]): string => ''
export interface PartToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
  label: string
  needsFolder: boolean
  run: (args: Record<string, unknown>, ctx: { folder?: string; projectId?: string }) => string
}
export const partToolSpecs = (): PartToolSpec[] => []
export const runPartTool = (_name: string, _args: Record<string, unknown>, _ctx: { folder?: string; projectId?: string }): string => '{}'
export const partsFolder = (): string => ''

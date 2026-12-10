import type { Project, ProjectWay, WayMark } from '../../shared/api'
import type { WayPiece, Workflow } from '../../shared/workflow'
import type { LocalTool } from '../../main/openai'

/** Public stand-in for Plotter's way (private add-on): no way is followed, so nothing is shown or sent. */

export const seedWays = (): { applied: string[]; ways: Record<string, string> } => ({ applied: [], ways: {} })
export const wayOf = (_p: Project): Workflow | null => null
export const piecesOf = (_p: Project): Map<WayPiece, string> => new Map()
export const projectWay = (_projectId: string): ProjectWay | null => null
export const projectWayParts = (_projectId: string): { guide: string; now: string; tools: LocalTool[] } | null => null
export const waySuggestion = (_projectId: string): { ask?: string; hint?: string } | null => null
export const markWay = (_projectId: string, _stepId: string, _mark: WayMark | null): void => undefined

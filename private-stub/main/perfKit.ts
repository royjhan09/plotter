import type { KitRule, PerfBudget, PerfKit, PerfPattern } from '../../shared/api'

/** Public stand-in for the performance kit (in Plotter's private folder): empty. */
export const PERF_CATEGORIES: string[] = []
const none = (): PerfKit => ({ budgets: [], rules: [], patterns: [], createdAt: 0, updatedAt: 0 })
export const getPerfKit = (): PerfKit => none()
export const perfFolder = (): string => ''
export const perfBrief = (_k?: PerfKit): string => ''
export const savePerfRule = (_r: Partial<KitRule> & { text: string }): PerfKit => none()
export const savePerfBudget = (_b: Partial<PerfBudget> & { name: string; limit: string }): PerfKit => none()
export const savePerfPattern = (_p: Partial<PerfPattern> & { name: string; code: string }, _by?: string): PerfKit => none()
export const removePerfItem = (_kind: 'rule' | 'budget' | 'pattern', _id: string): PerfKit => none()
export interface PerfToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown>
  label: string
  run: (args: Record<string, unknown>, by: string) => { output: string; card?: { title: string; output: string } }
}
export const perfToolSpecs = (): PerfToolSpec[] => []

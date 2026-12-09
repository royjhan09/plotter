import type { AnalysisMetric } from '../shared/api'
import { checkBudget, packageOf, run } from './projectAnalysis'

/**
 * Fix it's judge: a program, never a model. The project's own checks must pass (its tests, types and dead-code sweep,
 * where it has them), then the figure the fix targets is read where a check gives it at once (start code: npm run
 * budget); a figure that needs real use (start-up, slow frames) is measured from the app's record over the days after.
 */

/** The project's checks a fix must keep passing, as npm scripts. */
export const GUARDS = ['test', 'typecheck', 'deadcode'] as const
/** How long one check may take. */
const GUARD_TIMEOUT_MS = 10 * 60_000
/** How much of a failed check's output goes back to the coding AI: its end, where the failure is said. */
const TAIL_LINES = 25
const TAIL_CHARS = 3000

export interface FixVerdict {
  pass: boolean
  /** What the checks found: why not yet, or what passed. */
  line: string
  /** The target figure, when a check read it. */
  after?: number
}

const command = (script: string): string[] => (script === 'test' ? ['test'] : ['run', script])
export const tail = (out: string): string => out.trim().split(/\r?\n/).slice(-TAIL_LINES).join('\n').slice(-TAIL_CHARS)

/** Whether a fix is done: the project's checks, then its figure against the target where it can be read now. */
export async function judgeFix(folder: string, metric: AnalysisMetric, to: number): Promise<FixVerdict> {
  const scripts = packageOf(folder)?.scripts ?? {}
  const guards = GUARDS.filter((g) => scripts[g])
  for (const g of guards) {
    const r = await run('npm', command(g), folder, GUARD_TIMEOUT_MS)
    if (r.code !== 0) return { pass: false, line: `npm ${command(g).join(' ')} failed:\n${tail(r.out)}` }
  }
  const passed = guards.length ? `${guards.map((g) => `npm ${command(g).join(' ')}`).join(', ')} pass` : 'no checks in this folder'
  if (metric.kind !== 'startCode') return { pass: true, line: passed }
  const b = await checkBudget(folder)
  if ('error' in b) return { pass: false, line: `npm run budget gave no figure: ${b.error}` }
  if (b.kb > to) return { pass: false, line: `npm run budget: the first screen is ${b.kb} kB, the target ${to} kB.`, after: b.kb }
  return { pass: true, line: `${passed}; the first screen is ${b.kb} kB`, after: b.kb }
}

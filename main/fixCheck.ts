import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { AnalysisMetric } from '../shared/api'
import { checkBudget, packageOf, run } from './projectAnalysis'

/**
 * Fix it's judge: a program, never a model. The project's own checks must pass (its tests, types and dead-code sweep:
 * npm scripts, or the commands it names in .plotter/checks.json), then the figure the fix targets is read where a check
 * gives it at once (start code: npm run budget); a figure that needs real use (start-up, slow frames) is measured from
 * the app's record over the days after. A check that already failed before the fix blocks it only for new failures.
 */

/** The project's checks a fix must keep passing, as npm scripts. */
export const GUARDS = ['test', 'typecheck', 'deadcode'] as const
/** Where a project not run by npm names its checks: {"test": ["godot", "--headless", …]}, each run in its folder. */
export const CHECKS_FILE = '.plotter/checks.json'
/** How long one check may take. */
const GUARD_TIMEOUT_MS = 10 * 60_000
/** How long making a copy of the project at the commit before the fix may take. */
const COPY_TIMEOUT_MS = 2 * 60_000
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

/** A check the project has: what it is called on screen and to the model, and the command that runs it. */
export interface Guard {
  /** Its script or checks-file name (test). */
  name: string
  label: string
  cmd: string
  args: string[]
}

/** Finds a tool's program on this PC by its id (godot), for a declared check that names one. */
export type ToolPath = (id: string) => Promise<string | null>

const command = (script: string): string[] => (script === 'test' ? ['test'] : ['run', script])
export const tail = (out: string): string => out.trim().split(/\r?\n/).slice(-TAIL_LINES).join('\n').slice(-TAIL_CHARS)

/** The commands a project names in its checks file, checked: each a non-empty list of strings. */
export function declaredChecks(folder: string): Record<string, string[]> {
  try {
    const raw = JSON.parse(readFileSync(join(folder, CHECKS_FILE), 'utf8')) as Record<string, unknown>
    return Object.fromEntries(Object.entries(raw).filter((e): e is [string, string[]] => Array.isArray(e[1]) && e[1].length > 0 && e[1].every((a) => typeof a === 'string')))
  } catch {
    return {}
  }
}

/** The project's checks, in order: its npm scripts, then what its checks file names. */
export function guardsOf(folder: string): Guard[] {
  const scripts = packageOf(folder)?.scripts ?? {}
  const npm = GUARDS.filter((g) => scripts[g]).map((g) => ({ name: g, label: `npm ${command(g).join(' ')}`, cmd: 'npm', args: command(g) }))
  const declared = Object.entries(declaredChecks(folder)).map(([name, [cmd, ...args]]) => ({ name, label: `${name} (${[cmd, ...args].join(' ')})`, cmd: cmd!, args }))
  return [...npm, ...declared]
}

/** The lines of a check's output that say something failed, without the timings that differ from run to run. */
export function failLines(out: string): Set<string> {
  return new Set(
    out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /\b(fail(ed|s|ure)?|error)\b/i.test(l))
      .map((l) => l.replace(/\d+(\.\d+)?\s*(ms|s)\b/g, '#'))
  )
}

/** Runs a check, its program found by tool id when it names one this PC has. */
export async function runGuard(g: Guard, cwd: string, tool?: ToolPath): Promise<{ code: number; out: string }> {
  const found = g.cmd === 'npm' ? null : await tool?.(g.cmd)
  return run(found ?? g.cmd, g.args, cwd, GUARD_TIMEOUT_MS)
}

/**
 * The same check run on the project as it was at the commit before the fix (a copy beside it, sharing its installed
 * packages): its output, or null when the copy could not be made.
 */
async function runAtBase(folder: string, base: string, g: Guard, tool?: ToolPath): Promise<string | null> {
  const dir = mkdtempSync(join(tmpdir(), 'plotter-base-'))
  const made = await run('git', ['worktree', 'add', '--detach', dir, base], folder, COPY_TIMEOUT_MS)
  if (made.code !== 0) {
    rmSync(dir, { recursive: true, force: true })
    return null
  }
  const shared = join(dir, 'node_modules')
  try {
    if (existsSync(join(folder, 'node_modules'))) symlinkSync(join(folder, 'node_modules'), shared, 'junction')
    // the check as the project had it then
    const then = guardsOf(dir).find((x) => x.cmd === g.cmd && x.name === g.name) ?? g
    return (await runGuard(then, dir, tool)).out
  } finally {
    // the link goes first, so removing the copy can never reach the project's own packages
    if (existsSync(shared)) unlinkSync(shared)
    await run('git', ['worktree', 'remove', '--force', dir], folder, COPY_TIMEOUT_MS)
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

/** Whether a fix is done: the project's checks, then its figure against the target where it can be read now. */
export async function judgeFix(folder: string, metric: AnalysisMetric, to: number, opts: { base?: string; tool?: ToolPath } = {}): Promise<FixVerdict> {
  const guards = guardsOf(folder)
  const before: string[] = []
  for (const g of guards) {
    const r = await runGuard(g, folder, opts.tool)
    if (r.code === 0) continue
    // run gives -1 when the program itself was not found
    if (r.code === -1 && !r.out.trim()) return { pass: false, line: `${g.label} could not start: is ${g.cmd} on this PC?` }
    // excused only when what it says failed all failed before the fix too
    const said = failLines(r.out)
    const was = opts.base && said.size ? await runAtBase(folder, opts.base, g, opts.tool) : null
    const fresh = was === null ? null : [...said].filter((l) => !failLines(was).has(l))
    if (fresh && !fresh.length) {
      before.push(g.label)
      continue
    }
    return { pass: false, line: `${g.label} failed:\n${fresh?.length ? fresh.slice(-TAIL_LINES).join('\n').slice(-TAIL_CHARS) : tail(r.out)}` }
  }
  const clean = guards.filter((g) => !before.includes(g.label)).map((g) => g.label)
  const passed = guards.length ? [clean.length ? `${clean.join(', ')} pass` : '', before.length ? `${before.join(', ')} failed before the fix too, and the same way` : ''].filter(Boolean).join('; ') : 'no checks in this folder'
  if (metric.kind !== 'startCode') return { pass: true, line: passed }
  const b = await checkBudget(folder)
  if ('error' in b) return { pass: false, line: `npm run budget gave no figure: ${b.error}` }
  if (b.kb > to) return { pass: false, line: `npm run budget: the first screen is ${b.kb} kB, the target ${to} kB.`, after: b.kb }
  return { pass: true, line: `${passed}; the first screen is ${b.kb} kB`, after: b.kb }
}

/** What Plotter reads from an app's record, so what a newly recording app must write. */
const KINDS = new Set(['open', 'use', 'paid', 'slow', 'start', 'disk'])
const START_NAMES = ['window', 'paint']

/**
 * What an app wrote to its record while it was opened, checked against what Plotter reads: null when it wrote
 * nothing, else what is wrong with it (in a line for the coding AI) or what it recorded.
 */
export function recordVerdict(lines: string[]): FixVerdict | null {
  const events = lines.map((l) => l.trim()).filter(Boolean)
  if (!events.length) return null
  const wrong = new Set<string>()
  const seen: Record<string, unknown>[] = []
  for (const line of events) {
    let e: Record<string, unknown>
    try {
      e = JSON.parse(line) as Record<string, unknown>
    } catch {
      wrong.add(`a line is not JSON: ${line.slice(0, 80)}`)
      continue
    }
    seen.push(e)
    if (typeof e['at'] !== 'number') wrong.add(`at must be Unix time in ms (a number), not ${JSON.stringify(e['at'])}`)
    if (typeof e['kind'] !== 'string' || !KINDS.has(e['kind'])) wrong.add(`kind ${JSON.stringify(e['kind'])} is not one Plotter reads (${[...KINDS].join(', ')})`)
    if (typeof e['name'] !== 'string' || !e['name']) wrong.add('every event needs a name')
    if (e['kind'] === 'start' && !START_NAMES.includes(e['name'] as string)) wrong.add(`start-up is start "window" or "paint", not "${String(e['name'])}"`)
  }
  const disks = seen.filter((e) => e['kind'] === 'disk')
  if (disks.length && !disks.some((e) => e['name'] === 'data')) wrong.add('its data size is disk "data" (n: bytes)')
  if (!seen.some((e) => e['kind'] === 'start')) wrong.add('no start event: start "paint" (ms from launch to the first screen drawn)')
  if (wrong.size) return { pass: false, line: `Opened, it wrote ${events.length} events, but: ${[...wrong].join('; ')}.` }
  const start = seen.find((e) => e['kind'] === 'start')!
  return { pass: true, line: `opened, it recorded ${events.length} events (start-up ${String(start['ms'])} ms)`, after: 1 }
}

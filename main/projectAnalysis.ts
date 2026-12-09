import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { AppDisk, AppFeatures, BudgetCheck, ProjectAnalysisState } from '../shared/api'
import { appRecordAt, sizeOf, type AppRecord } from './appRecord'
import { addDays, type EventDay } from './eventSummary'

/**
 * A project's Analysis tab, from what its app records in its own folder (appRecord.ts: the starters keep it in
 * .plotter/records/events while the app runs from source) and what Plotter can measure there itself (the folder's
 * size, the start-code budget). Read when a section opens; nothing runs while it is open.
 */
export const recordsDir = (folder: string): string => join(folder, '.plotter', 'records', 'events')

const records = new Map<string, AppRecord>()
/** The app's record in a folder (null: it keeps none there yet). */
export function recordsOf(folder: string): AppRecord | null {
  if (!existsSync(recordsDir(folder))) return null
  let r = records.get(folder)
  if (!r) records.set(folder, (r = appRecordAt(() => recordsDir(folder))))
  return r
}

/** Pages opened and features used, most first. */
export function appFeaturesOf(days: { r: EventDay }[]): AppFeatures {
  const all = Object.entries(addDays(days.map((d) => d.r)))
  const of = (kind: string): AppFeatures['pages'] =>
    all
      .filter(([k]) => k.startsWith(`${kind}|`))
      .map(([k, r]) => ({ name: k.slice(kind.length + 1), n: r.n, lastAt: r.seenAt }))
      .sort((a, b) => b.n - a.n)
  return { pages: of('open'), features: of('use') }
}

/** The data's size on each day of the range, from that day's last snapshot (0: none that day). */
export function dataPerDay(days: { day: string; r: EventDay }[], range: string[]): AppDisk['perDay'] {
  const byDay = new Map(days.map((d) => [d.day, d.r]))
  return range.map((day) => ({ day, bytes: byDay.get(day)?.['disk|data']?.last ?? 0 }))
}

/** Runs a command in a folder: its exit code (-1: it did not run, or ran out of time) and what it printed. */
export const run = (cmd: string, args: string[], cwd: string, timeout: number): Promise<{ code: number; out: string }> =>
  new Promise((done) =>
    execFile(cmd, args, { cwd, timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024, shell: process.platform === 'win32' && cmd === 'npm' }, (err, stdout, stderr) =>
      done({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, out: `${stdout}${stderr}` })
    )
  )

/** The top entries git ignores (its tools make them again); without git, the plain names .gitignore lists. */
async function ignoredOf(folder: string, names: string[]): Promise<Set<string>> {
  if (!names.length) return new Set()
  const r = await run('git', ['check-ignore', '--', ...names], folder, 10_000)
  // 0: some ignored, 1: none; anything else: not a repository, or no git
  if (r.code === 0 || r.code === 1) return new Set(r.out.split(/\r?\n/).map((l) => l.trim().replace(/\/$/, '')).filter(Boolean))
  const listed = existsSync(join(folder, '.gitignore')) ? readFileSync(join(folder, '.gitignore'), 'utf8').split(/\r?\n/) : []
  return new Set(listed.map((l) => l.trim().replace(/^\//, '').replace(/\/$/, '')).filter((l) => l && !/[*?![#]/.test(l)))
}

/** The folder by its top entries, biggest first. */
export async function folderParts(folder: string): Promise<AppDisk['parts']> {
  const names = (await readdir(folder).catch(() => [] as string[])).filter((n) => n !== '.git')
  const ignored = await ignoredOf(folder, names)
  const parts = await Promise.all(names.map(async (name) => ({ name, bytes: await sizeOf(join(folder, name)), rebuildable: ignored.has(name) })))
  return parts.filter((p) => p.bytes > 0).sort((a, b) => b.bytes - a.bytes)
}

/** The budget's line: "First screen: 533 kB of script in 18 files (budget 550 kB)". */
export function budgetOf(out: string): { kb: number; budget: number } | null {
  const m = /First screen: (\d+) kB[^\n]*\(budget (\d+) kB\)/.exec(out)
  return m ? { kb: Number(m[1]), budget: Number(m[2]) } : null
}

/** The project's package.json: its scripts and its checks (null: it has none). */
export function packageOf(folder: string): { scripts?: Record<string, string>; checks?: { startBudgetKb?: number } } | null {
  try {
    return JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { scripts?: Record<string, string>; checks?: { startBudgetKb?: number } }
  } catch {
    return null
  }
}
const hasBudget = (folder: string): boolean => !!packageOf(folder)?.scripts?.['budget']

/** The project's start-code budget, with the last check its record kept (null: it has no budget to run). */
export function budgetState(folder: string, days: { r: EventDay }[]): ProjectAnalysisState['budget'] {
  if (!hasBudget(folder)) return null
  const last = [...days].reverse().find((d) => d.r['check|budget'])?.r['check|budget']
  const limit = packageOf(folder)?.checks?.startBudgetKb
  return last && limit ? { last: { kb: last.last, budget: limit, at: last.lastAt } } : {}
}

/** How long the start-code budget may take (it builds the app into a scratch folder). */
const BUDGET_TIMEOUT_MS = 5 * 60_000

/** Runs the project's start-code budget and notes the figure in its record (when it keeps one). */
export async function checkBudget(folder: string): Promise<BudgetCheck> {
  if (!hasBudget(folder)) return { error: 'No budget script' }
  const r = await run('npm', ['run', 'budget'], folder, BUDGET_TIMEOUT_MS)
  const b = budgetOf(r.out)
  if (!b) return { error: r.out.trim().split(/\r?\n/).slice(-1)[0] || 'The budget gave no figure' }
  recordsOf(folder)?.note({ kind: 'check', name: 'budget', n: b.kb })
  return { ...b, at: Date.now() }
}

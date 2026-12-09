import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { callRecord, type CallRecord } from './callRecord'
import { EVENT_DAY_VERSION, rollEvents, type EventDay, type EventLine } from './eventSummary'

/**
 * An app's own record of what it does (pages opened, features used, paid services called, start-up, slow frames, its
 * data's size), as small events in a file per day with each day rolled up once (callRecord + eventSummary). Nothing
 * here knows the app: give it the folder. A desktop app run from source keeps it in its project's
 * `.plotter/records/events`, where the tool that built it reads it.
 */
export interface AppRecord {
  record: CallRecord<EventLine, EventDay>
  /** Notes one event now. */
  note: (e: Omit<EventLine, 'at'>) => void
  /**
   * A call to a paid service, timed and noted with whether it went through (noteOf: what its answer says: a failure,
   * a dollar figure). No price is written into the app: dollars are kept only where the service's answer gives them.
   */
  paid: <T>(service: string, run: () => Promise<T>, noteOf?: (r: T) => { ok?: boolean; usd?: number }) => Promise<T>
}

export function appRecordAt(dir: () => string): AppRecord {
  const record = callRecord<EventLine, EventDay>(dir, { rollup: { version: EVENT_DAY_VERSION, make: rollEvents } })
  const note = (e: Omit<EventLine, 'at'>): void => record.add({ at: Date.now(), ...e })
  async function paid<T>(service: string, run: () => Promise<T>, noteOf?: (r: T) => { ok?: boolean; usd?: number }): Promise<T> {
    const t = Date.now()
    try {
      const r = await run()
      const said = noteOf?.(r) ?? {}
      note({ kind: 'paid', name: service, ms: Date.now() - t, ok: said.ok ?? true, ...(said.usd ? { usd: said.usd } : {}) })
      return r
    } catch (e) {
      note({ kind: 'paid', name: service, ms: Date.now() - t, ok: false })
      throw e
    }
  }
  return { record, note, paid }
}

/** What a window may report (appTrack.ts): a page opened, a feature used, slow frames on a page, its first paint. */
export type WindowEventKind = 'open' | 'use' | 'slow' | 'start'

/**
 * A window's report made safe to keep, or null: a known kind, a short name, whole non-negative numbers. startMs, when
 * given, times a 'start' from the process's start (a desktop app's main) rather than the window's own clock.
 */
export function windowEvent(kind: unknown, name: unknown, n?: unknown, ms?: unknown, startMs?: () => number): Omit<EventLine, 'at'> | null {
  if (kind !== 'open' && kind !== 'use' && kind !== 'slow' && kind !== 'start') return null
  const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined)
  const count = num(n)
  const time = kind === 'start' && startMs ? Math.round(startMs()) : num(ms)
  return { kind, name: String(name ?? '').slice(0, 80), ...(count !== undefined ? { n: count } : {}), ...(time !== undefined ? { ms: time } : {}) }
}

/** At most this many entries of a folder are looked at together (a cache holds thousands of files). */
const AT_ONCE = 64

/** A file's or folder's size in bytes (links are not followed; what cannot be read counts as 0). */
export async function sizeOf(path: string): Promise<number> {
  const st = await lstat(path).catch(() => null)
  if (!st || st.isSymbolicLink()) return 0
  if (!st.isDirectory()) return st.size
  const names = await readdir(path).catch(() => [] as string[])
  let n = 0
  for (let i = 0; i < names.length; i += AT_ONCE) n += (await Promise.all(names.slice(i, i + AT_ONCE).map((x) => sizeOf(join(path, x))))).reduce((a, b) => a + b, 0)
  return n
}

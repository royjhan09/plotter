import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A record of calls (model calls, runs, anything with a time and numbers), kept on disk as one line each in a file
 * per day: written by appending (nothing is rewritten), now and then rather than per call, and read back by day.
 * Days past keepDays are folded into daily totals by key (one small file) and their detail is deleted, so the
 * record never grows without limit. Several processes may append to the same folder: a day is read again only when
 * its file's time or size changed, and what this process appended itself is added to its copy without a re-read.
 */

export interface CallRecordOptions<E extends { at: number }> {
  /** Days of detail kept (default 28). */
  keepDays?: number
  /** How long a new entry may wait before it is written (default 3 s). */
  flushMs?: number
  /** What an entry's daily total is kept under once its detail is gone (e.g. what the call was for). */
  key: (e: E) => string
  /** The numbers summed into that total. */
  numbers: (e: E) => Record<string, number>
}

/** A day's totals: key → summed numbers (with n, how many entries). */
export type DayTotals = Record<string, Record<string, number>>

export interface CallRecord<E extends { at: number }> {
  add(e: E): void
  /** Writes what waits now (call before the process ends). */
  flush(): void
  /** Entries from a time on, oldest first (only days still kept in detail). */
  since(at: number): E[]
  /** Daily totals of the days folded away, by day (YYYY-MM-DD). */
  totals(): Record<string, DayTotals>
}

const pad = (n: number): string => String(n).padStart(2, '0')
/** The local day a time falls in, as YYYY-MM-DD. */
export const dayOf = (at: number): string => {
  const d = new Date(at)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/

export function callRecord<E extends { at: number }>(dir: () => string, o: CallRecordOptions<E>): CallRecord<E> {
  const keepDays = o.keepDays ?? 28
  const flushMs = o.flushMs ?? 3000
  let pending: E[] = []
  let timer: ReturnType<typeof setTimeout> | null = null
  const days = new Map<string, { stamp: string; entries: E[] }>()
  let prunedOn = ''

  const fileOf = (day: string): string => join(dir(), `${day}.jsonl`)
  const stampOf = (path: string): string => {
    try {
      const st = statSync(path)
      return `${st.mtimeMs}:${st.size}`
    } catch {
      return ''
    }
  }
  const parse = (text: string): E[] => {
    const out: E[] = []
    for (const line of text.split('\n')) {
      if (!line) continue
      try {
        out.push(JSON.parse(line) as E)
      } catch {
        // a line cut short (the app stopped mid-write) is skipped
      }
    }
    return out
  }
  const readDay = (day: string): E[] => {
    const path = fileOf(day)
    const stamp = stampOf(path)
    const had = days.get(day)
    if (had && had.stamp === stamp) return had.entries
    let entries: E[] = []
    try {
      entries = parse(readFileSync(path, 'utf8'))
    } catch {
      // no file for that day
    }
    days.set(day, { stamp, entries })
    return entries
  }

  const totalsPath = (): string => join(dir(), 'totals.json')
  const readTotals = (): Record<string, DayTotals> => {
    try {
      return JSON.parse(readFileSync(totalsPath(), 'utf8')) as Record<string, DayTotals>
    } catch {
      return {}
    }
  }
  /** Days past keepDays: summed into the totals, then deleted (once a day). */
  const prune = (now: number): void => {
    const today = dayOf(now)
    if (prunedOn === today) return
    prunedOn = today
    const oldest = dayOf(now - (keepDays - 1) * 86_400_000)
    let names: string[] = []
    try {
      names = readdirSync(dir())
    } catch {
      return
    }
    const old = names.map((n) => DAY_FILE.exec(n)?.[1]).filter((d): d is string => !!d && d < oldest)
    if (!old.length) return
    const totals = readTotals()
    for (const day of old) {
      const t: DayTotals = totals[day] ?? {}
      for (const e of readDay(day)) {
        const k = o.key(e)
        const sum = (t[k] ??= { n: 0 })
        sum['n'] = (sum['n'] ?? 0) + 1
        for (const [name, v] of Object.entries(o.numbers(e))) if (Number.isFinite(v)) sum[name] = (sum[name] ?? 0) + v
      }
      totals[day] = t
    }
    writeFileSync(totalsPath(), JSON.stringify(totals))
    for (const day of old) {
      rmSync(fileOf(day), { force: true })
      days.delete(day)
    }
  }

  const flush = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
    if (!pending.length) return
    const batch = pending
    pending = []
    mkdirSync(dir(), { recursive: true })
    const byDay = new Map<string, E[]>()
    for (const e of batch) {
      const d = dayOf(e.at)
      byDay.set(d, [...(byDay.get(d) ?? []), e])
    }
    for (const [day, list] of byDay) {
      const path = fileOf(day)
      const before = stampOf(path)
      appendFileSync(path, list.map((e) => `${JSON.stringify(e)}\n`).join(''))
      // our own lines join our copy without reading the file again, unless someone else wrote it meanwhile
      const had = days.get(day)
      if (had && had.stamp === before) days.set(day, { stamp: stampOf(path), entries: [...had.entries, ...list] })
    }
    prune(Date.now())
  }

  return {
    add(e) {
      pending.push(e)
      if (!timer) timer = setTimeout(flush, flushMs)
    },
    flush,
    since(at) {
      const out: E[] = []
      const today = dayOf(Date.now())
      const seen = new Set<string>()
      // by half days, so a day of 23 or 25 hours is neither skipped nor read twice
      for (let t = at; ; t += 43_200_000) {
        const d = dayOf(t)
        if (d > today) break
        if (seen.has(d)) continue
        seen.add(d)
        for (const e of readDay(d)) if (e.at >= at) out.push(e)
      }
      for (const e of pending) if (e.at >= at) out.push(e)
      return out.sort((a, b) => a.at - b.at)
    },
    totals: () => (existsSync(totalsPath()) ? readTotals() : {})
  }
}

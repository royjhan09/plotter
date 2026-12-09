import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A record of calls (model calls, runs, anything with a time and numbers), kept on disk as one line each in a file
 * per day: written by appending (nothing is rewritten), now and then rather than per call, and read back by day.
 *
 * Each finished day is also summed once into a rollup (what the caller's make() returns: a few kB whatever the day
 * held), so a chart over weeks reads a few small files rather than every line: the rollup is stamped with its day
 * file's time and size and its shape's version, and made again only when either changed (a late line from another
 * process, a new shape). Today is summed from its lines on each ask. Days past keepDays lose their detail and keep
 * their rollup. Several processes may append to the same folder: a day is read again only when its file changed, and
 * what this process appended itself joins its copy without a re-read.
 */

export interface CallRecordOptions<E extends { at: number }, R> {
  /** Days of detail kept (default 28). */
  keepDays?: number
  /** How long a new entry may wait before it is written (default 3 s). */
  flushMs?: number
  /** A day's sums; version names its shape, so a new shape makes the kept days again. */
  rollup: { version: number; make: (entries: E[]) => R }
}

export interface CallRecord<E extends { at: number }, R> {
  add(e: E): void
  /** Writes what waits now (call before the process ends). */
  flush(): void
  /** Entries from a time on, oldest first (only days still kept in detail). */
  since(at: number): E[]
  /** Each day's rollup from a day (YYYY-MM-DD) to today, oldest first; today's from its lines, now. */
  rollups(from: string): { day: string; r: R }[]
}

const pad = (n: number): string => String(n).padStart(2, '0')
/** The local day a time falls in, as YYYY-MM-DD. */
export const dayOf = (at: number): string => {
  const d = new Date(at)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/
/** The days from one to another (YYYY-MM-DD), both included, oldest first. */
export function daysFrom(from: string, to: string): string[] {
  const [y, m, d] = from.split('-').map(Number)
  const out: string[] = []
  for (let i = 0; out.length < 4000; i++) {
    const day = dayOf(new Date(y!, m! - 1, d! + i, 12).getTime())
    if (day > to) break
    out.push(day)
  }
  return out
}

export function callRecord<E extends { at: number }, R>(dir: () => string, o: CallRecordOptions<E, R>): CallRecord<E, R> {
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

  const rolled = new Map<string, { stamp: string; r: R }>()
  const rollPath = (day: string): string => join(dir(), 'rollups', `${day}.json`)
  /** A finished day's rollup: kept while its day file is as it was summed, else made again and kept. */
  const rollDay = (day: string): R | undefined => {
    const stamp = stampOf(fileOf(day))
    const late = pending.some((e) => dayOf(e.at) === day)
    if (late) return o.rollup.make([...readDay(day), ...pending.filter((e) => dayOf(e.at) === day)])
    const had = rolled.get(day)
    if (had && had.stamp === stamp) return had.r
    try {
      const kept = JSON.parse(readFileSync(rollPath(day), 'utf8')) as { v: number; stamp: string; r: R }
      // with no detail left it cannot be made again, so it stands as it was kept (an older shape too: readers take
      // what a new shape adds as absent)
      if (!stamp || (kept.v === o.rollup.version && kept.stamp === stamp)) {
        rolled.set(day, { stamp, r: kept.r })
        return kept.r
      }
    } catch {
      // none kept yet
    }
    if (!stamp) return undefined
    const r = o.rollup.make(readDay(day))
    mkdirSync(join(dir(), 'rollups'), { recursive: true })
    writeFileSync(rollPath(day), JSON.stringify({ v: o.rollup.version, stamp, r }))
    rolled.set(day, { stamp, r })
    // summed: its lines need not stay in memory
    days.delete(day)
    return r
  }
  /** Days past keepDays: rolled up if they are not yet, then their detail deleted (once a day). */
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
    for (const day of old) {
      rollDay(day)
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
    rollups(from) {
      const today = dayOf(Date.now())
      const out: { day: string; r: R }[] = []
      for (const day of daysFrom(from, today)) {
        const r = day === today ? o.rollup.make([...readDay(day), ...pending.filter((e) => dayOf(e.at) === day)]) : rollDay(day)
        if (r !== undefined) out.push({ day, r })
      }
      return out
    }
  }
}

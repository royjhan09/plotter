/** One event: what happened (kind) to what (name), with a time, a number, whether it went through and its cost. */
export interface EventLine {
  at: number
  kind: string
  name: string
  ms?: number
  n?: number
  ok?: boolean
  usd?: number
}

/**
 * What happens in the app, as small events (pages opened, features used, calls to paid services, start-up, slow
 * frames, the data's size on disk), summed per day by kind and name: how often, how long, how many failed, what it
 * cost where the service says, and the latest value (a size). Pure: kept by a callRecord (main/eventRecord.ts).
 */
export interface EventRoll {
  n: number
  /** Time summed over the events that had one, and the slowest. */
  ms: number
  timed: number
  slowest: number
  /** Their numbers summed (long frames, bytes…), and the latest one with when. */
  sum: number
  last: number
  lastAt: number
  fails: number
  usd: number
  /** When the latest one happened. */
  seenAt: number
}
/** A day's events, by kind|name. */
export type EventDay = Record<string, EventRoll>
/** Bumped when EventDay changes shape: the kept days are summed again. */
export const EVENT_DAY_VERSION = 2

export function rollEvents(events: EventLine[]): EventDay {
  const day: EventDay = {}
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    const r = (day[`${e.kind}|${e.name}`] ??= { n: 0, ms: 0, timed: 0, slowest: 0, sum: 0, last: 0, lastAt: 0, fails: 0, usd: 0, seenAt: 0 })
    r.n += 1
    r.seenAt = e.at
    if (e.ms !== undefined) {
      r.ms += e.ms
      r.timed += 1
      r.slowest = Math.max(r.slowest, e.ms)
    }
    if (e.n !== undefined) {
      r.sum += e.n
      r.last = e.n
      r.lastAt = e.at
    }
    if (e.ok === false) r.fails += 1
    if (e.usd) r.usd += e.usd
  }
  return day
}

/** The days' rolls added up per kind|name (a size keeps its latest value). */
export function addDays(days: EventDay[]): EventDay {
  const out: EventDay = {}
  for (const d of days)
    for (const [k, r] of Object.entries(d)) {
      const o = (out[k] ??= { n: 0, ms: 0, timed: 0, slowest: 0, sum: 0, last: 0, lastAt: 0, fails: 0, usd: 0, seenAt: 0 })
      o.seenAt = Math.max(o.seenAt, r.seenAt ?? 0)
      o.n += r.n
      o.ms += r.ms
      o.timed += r.timed
      o.slowest = Math.max(o.slowest, r.slowest)
      o.sum += r.sum
      if (r.lastAt >= o.lastAt) ((o.last = r.last), (o.lastAt = r.lastAt))
      o.fails += r.fails
      o.usd += r.usd
    }
  return out
}

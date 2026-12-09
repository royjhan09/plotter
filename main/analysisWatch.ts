import type { AnalysisMetric, AnalysisWarning, FeatureUse, PlanForecast } from '../shared/api'
import { dayOf, daysFrom } from './callRecord'
import type { EventDay } from './eventSummary'
import { partsOfPlan, type UsageDay } from './usageSummary'

/**
 * What Analysis watches: a figure a Lab idea should move, measured the same way before and after the change, and the
 * warnings worked out from what the records already hold (nothing here runs on a timer or asks a model).
 */

/** One figure over the given days: tokens and frames a week, start-up in ms, caches in bytes (null: nothing recorded). */
export function measureOver(m: AnalysisMetric, days: string[], usage: { day: string; r: UsageDay }[], events: { day: string; r: EventDay }[]): number | null {
  if (!days.length) return null
  const inDays = new Set(days)
  const u = usage.filter((d) => inDays.has(d.day))
  const e = events.filter((d) => inDays.has(d.day))
  const perWeek = (n: number): number => Math.round((n * 7) / days.length)
  switch (m.kind) {
    case 'parts': {
      const mine = partsOfPlan(u, m.who).filter((p) => m.parts.includes(p.name))
      return perWeek(mine.reduce((n, p) => n + p.tokens, 0))
    }
    case 'slow':
      return perWeek(e.reduce((n, d) => n + (d.r[`slow|${m.page}`]?.sum ?? 0), 0))
    case 'start': {
      // to the window ready; an app with no window of its own (a web app) to its first paint
      const key = e.some((d) => d.r['start|window']?.timed) ? 'start|window' : 'start|paint'
      const timed = e.reduce((n, d) => n + (d.r[key]?.timed ?? 0), 0)
      return timed ? Math.round(e.reduce((n, d) => n + (d.r[key]?.ms ?? 0), 0) / timed) : null
    }
    case 'caches': {
      const last = [...e].reverse().find((d) => d.r['disk|caches'])
      return last ? last.r['disk|caches']!.last : null
    }
    case 'recording':
      // the app's own events: a check Plotter ran and noted there is not the app recording
      return e.filter((d) => Object.keys(d.r).some((k) => !k.startsWith('check|'))).length
    case 'startCode': {
      const last = [...e].reverse().find((d) => d.r['check|budget'])
      return last ? last.r['check|budget']!.last : null
    }
  }
}

/** The page's range when an idea is saved: the `days` up to today. */
export const rangeDaysOf = (days: number, now: number): string[] => {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - (days - 1))
  return daysFrom(dayOf(d.getTime()), dayOf(now))
}

/** The whole days after `since` (the day of the change is part before, part after: left out), up to yesterday, the latest `most`. */
export function wholeDaysSince(since: number, now: number, most: number): string[] {
  const after = new Date(since)
  after.setHours(0, 0, 0, 0)
  after.setDate(after.getDate() + 1)
  const yesterday = new Date(now)
  yesterday.setHours(0, 0, 0, 0)
  yesterday.setDate(yesterday.getDate() - 1)
  if (after.getTime() > yesterday.getTime()) return []
  return daysFrom(dayOf(after.getTime()), dayOf(yesterday.getTime())).slice(-most)
}

/** A figure's mark for "dismissed until it changes": it moves when the figure grows by about 40% (half a doubling). */
export const growthMark = (n: number): string => String(Math.floor(2 * Math.log2(Math.max(1, n))))

/** A budget's limit in ms, read from its words (the performance kit's Opens: "the first screen within 1 s …"). */
export function budgetMs(limit: string): number | undefined {
  const m = /(\d+(?:\.\d+)?)\s*(ms|s)\b/.exec(limit)
  return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : undefined
}

export interface WatchInput {
  /** A project's warnings carry its id first, so each project keeps its own dismissals. */
  scope?: string
  forecast: PlanForecast[]
  /** The latest snapshot's sizes by part (disk|work, disk|caches…). */
  disk?: Record<string, number>
  features: FeatureUse[]
  /** The window's usual start-up over the last week, and the Opens budget. */
  startMs?: number | null
  budget?: number
  /** A project's last start-code check against its budget. */
  startCode?: { kb: number; budget: number }
  /** A project's slow frames this week, by page. */
  slow?: { name: string; frames: number; worst: number }[]
  dismissed: Record<string, string>
}

/** What to warn about now, without the ones put away while their mark is the same. */
export function warningsOf(o: WatchInput): AnalysisWarning[] {
  const out: AnalysisWarning[] = []
  for (const f of o.forecast)
    if (f.fullAt && f.resetsAt && f.fullAt < f.resetsAt) out.push({ id: `limit:${f.who}:${f.window}`, mark: String(f.resetsAt), kind: 'limit', who: f.who, window: f.window, fullAt: f.fullAt, resetsAt: f.resetsAt })
  if (o.disk) {
    const caches = o.disk['caches'] ?? 0
    // this copy's own data: the other copy's profile is not its to judge
    const of = Object.entries(o.disk).reduce((n, [k, v]) => n + (k === 'other' ? 0 : v), 0)
    if (caches > of / 2) out.push({ id: 'caches', mark: growthMark(caches), kind: 'caches', bytes: caches, of })
  }
  for (const f of o.features) if (f.on && f.replies > 0 && f.used === 0 && f.tokens > 0) out.push({ id: `idle:${f.key}`, mark: growthMark(f.replies), kind: 'idle', feature: f.key, replies: f.replies, tokens: f.tokens })
  if (o.startMs && o.budget && o.startMs > o.budget) out.push({ id: 'start', mark: growthMark(o.startMs), kind: 'start', ms: o.startMs, budget: o.budget })
  if (o.startCode && o.startCode.kb > o.startCode.budget) out.push({ id: 'startCode', mark: growthMark(o.startCode.kb), kind: 'startCode', ...o.startCode })
  // the budget allows no frame over 50 ms: the page with the most says it first
  const slow = o.slow?.reduce<{ name: string; frames: number; worst: number } | undefined>((a, b) => (b.frames > (a?.frames ?? 0) ? b : a), undefined)
  if (slow?.frames) out.push({ id: `slow:${slow.name}`, mark: growthMark(slow.frames), kind: 'slow', page: slow.name, frames: slow.frames, worst: slow.worst })
  return out.map((w) => (o.scope ? { ...w, id: `${o.scope}:${w.id}` } : w)).filter((w) => o.dismissed[w.id] !== w.mark)
}

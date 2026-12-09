import type { PlanForecast, PlanWindow } from '../shared/api'

/**
 * When a plan's limit would be reached at the recent rate, from what the record already holds (no model call, no
 * request of its own). A Claude window says what share it had used when Claude Code last reported it; the tokens spent
 * in that window up to then give its share per token, which carries it on to now and on at the recent rate. ChatGPT's
 * plan says nothing until it refuses a call: its limit is taken as the average of what had been spent in the 5 hours
 * before each past refusal.
 */
const HOUR = 3_600_000

/** A Claude window's length from its name (five_hour, seven_day…); unknown ones get no forecast. */
export function windowMs(name: string): number | undefined {
  return /^five_hour/.test(name) ? 5 * HOUR : /^seven_day/.test(name) ? 168 * HOUR : undefined
}

/** tokens(from, to): what the plan spent between two times. perHour: its recent rate. */
export function claudeForecast(name: string, w: PlanWindow, reportedAt: number | undefined, tokens: (from: number, to: number) => number, perHour: number, now: number): PlanForecast | undefined {
  if (w.resetsAt && w.resetsAt <= now) return undefined
  const base: PlanForecast = { who: 'claude', window: name, used: Math.min(1, w.used), ...(w.resetsAt ? { resetsAt: w.resetsAt } : {}) }
  const len = windowMs(name)
  if (!len || !w.resetsAt || !reportedAt || !w.used) return base
  const then = tokens(Math.max(w.resetsAt - len, 0), reportedAt)
  if (!then) return base
  const perToken = w.used / then
  const used = Math.min(1, w.used + tokens(reportedAt, now) * perToken)
  if (used >= 1) return { ...base, used, fullAt: now }
  if (!perHour) return { ...base, used, ahead: used }
  const fullAt = Math.round(now + ((1 - used) / (perToken * perHour)) * HOUR)
  const ahead = Math.min(1, used + perToken * perHour * ((w.resetsAt - now) / HOUR))
  return { ...base, used, ahead, ...(fullAt < w.resetsAt ? { fullAt } : {}) }
}

/** hits: how many past refusals and the tokens spent in the 5 hours before them, summed. */
export function chatgptForecast(spent5h: number, hits: { n: number; sum: number }, perHour: number, limitAt: number | undefined, now: number): PlanForecast {
  const base: PlanForecast = { who: 'chatgpt', window: 'five_hour', spent: spent5h, hits: hits.n }
  if (limitAt) return { ...base, used: 1, fullAt: limitAt }
  if (!hits.n || !hits.sum) return base
  const limit = hits.sum / hits.n
  const used = Math.min(1, spent5h / limit)
  // a rolling window: at a steady rate it holds 5 hours' worth, so a rate under limit / 5 never reaches it
  const reaches = perHour * 5 >= limit
  return { ...base, limit: Math.round(limit), used, ahead: Math.max(used, Math.min(1, (perHour * 5) / limit)), ...(reaches ? { fullAt: Math.round(now + (Math.max(0, limit - spent5h) / perHour) * HOUR) } : {}) }
}

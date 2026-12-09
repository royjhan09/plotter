import type { SpeedSummary, Timing, UsagePlan } from '../shared/api'
import { addDays, type EventDay, type EventRoll } from './eventSummary'

/**
 * Analysis › Speed from the records: the window's start-up (to ready, to first paint) and per day, the long frames by
 * page (each slow event is one page's frames over a minute: n of them, ms the worst), and how long replies took (the
 * usage record's sums). range: every day of the range, oldest first.
 */
const timing = (r?: EventRoll): Timing => (r?.timed ? { n: r.timed, usual: Math.round(r.ms / r.timed), slowest: r.slowest } : { n: 0, usual: 0, slowest: 0 })
const fromPlan = (p?: UsagePlan): Timing => (p?.timed ? { n: p.timed, usual: Math.round(p.ms / p.timed), slowest: p.slowest } : { n: 0, usual: 0, slowest: 0 })

export function speedOf(days: { day: string; r: EventDay }[], range: string[], plans: UsagePlan[]): SpeedSummary {
  const all = addDays(days.map((d) => d.r))
  const byDay = new Map(days.map((d) => [d.day, d.r]))
  // a web app has no window of its own: its start-up is its first paint
  const start = all['start|window']?.timed ? 'start|window' : 'start|paint'
  const slow = Object.entries(all)
    .filter(([k]) => k.startsWith('slow|'))
    .map(([k, r]) => ({ name: k.slice(5), frames: r.sum, worst: r.slowest }))
    .sort((a, b) => b.frames - a.frames)
  return {
    window: timing(all['start|window']),
    paint: timing(all['start|paint']),
    perDay: range.map((day) => ({ day, ms: timing(byDay.get(day)?.[start]).usual })),
    slow,
    replies: { chatgpt: fromPlan(plans.find((p) => p.who === 'chatgpt')), claude: fromPlan(plans.find((p) => p.who === 'claude')) }
  }
}

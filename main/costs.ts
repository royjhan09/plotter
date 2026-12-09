import type { CostsSummary } from '../shared/api'
import { addDays, type EventDay } from './eventSummary'

/**
 * Analysis › Costs: the calls to paid services over the range, by service (how many, how many failed, their time,
 * and dollars where the service's answer gave them), each with its own page, and the calls per day. Claude Code's
 * estimate at API prices sits beside them (it is not billed on a plan). range: every day of the range, oldest first
 * (a day with no calls shows empty).
 */
export function costsOf(days: { day: string; r: EventDay }[], range: string[], service: (id: string) => { name: string; site?: string }, claude: { usd: number; tokens: number }): CostsSummary {
  const all = addDays(days.map((d) => d.r))
  const services = Object.entries(all)
    .filter(([k]) => k.startsWith('paid|'))
    .map(([k, r]) => {
      const id = k.slice(5)
      return { id, ...service(id), calls: r.n, fails: r.fails, ms: r.timed ? Math.round(r.ms / r.timed) : 0, slowest: r.slowest, usd: r.usd }
    })
    .sort((a, b) => b.usd - a.usd || b.calls - a.calls)
  const byDay = new Map(days.map((d) => [d.day, d.r]))
  const perDay = range.map((day) => {
    const paid = Object.entries(byDay.get(day) ?? {}).filter(([k]) => k.startsWith('paid|'))
    return { day, calls: paid.reduce((n, [, x]) => n + x.n, 0), usd: paid.reduce((n, [, x]) => n + x.usd, 0) }
  })
  return { services, perDay, claude }
}

import type { CostsSummary, FoundService } from '../shared/api'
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

const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * The paid services found in a project's code joined to what its app recorded: a recorded one (named by the app,
 * matched loosely: openai, OpenAI) gains where it is called; one never recorded yet is listed with no calls.
 */
export function withFound(s: CostsSummary, found: FoundService[]): CostsSummary {
  const same = (x: { id: string; name: string }, f: FoundService): boolean => [x.id, x.name].some((n) => plain(n).includes(f.id) || plain(n).includes(plain(f.name)))
  const services = s.services.map((x) => {
    const f = found.find((f) => same(x, f))
    return f ? { ...x, where: f.where, site: x.site ?? f.site } : x
  })
  const unrecorded = found.filter((f) => !s.services.some((x) => same(x, f))).map((f) => ({ id: f.id, name: f.name, site: f.site, calls: 0, fails: 0, ms: 0, slowest: 0, usd: 0, where: f.where }))
  return { ...s, services: [...services, ...unrecorded] }
}

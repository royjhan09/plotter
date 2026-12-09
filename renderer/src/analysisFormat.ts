import type { AnalysisMetric } from '../../shared/api'
import { NAV } from './settingsRail'

/** Numbers as the Analysis page shows them (its sections share these). */
export const fmt = (n: number): string => {
  const a = Math.abs(n)
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${Math.round(a / 1e3)}k` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}k` : String(Math.round(a))
  return n < 0 ? `−${s}` : s
}
export const money = (n: number): string => (n > 0 && n < 0.01 ? '<$0.01' : `$${n >= 100 ? Math.round(n) : n.toFixed(2)}`)
export const pct = (n: number): string => `${Math.round(n * 100)}%`
/** A size on disk, in the units Windows shows (1 KB = 1024 bytes). */
export const bytes = (n: number): string => {
  const [v, u] = n >= 1024 ** 3 ? [n / 1024 ** 3, 'GB'] : n >= 1024 ** 2 ? [n / 1024 ** 2, 'MB'] : [n / 1024, 'KB']
  return `${v >= 10 ? Math.round(v) : v.toFixed(1)} ${u}`
}
/** A duration: seconds under ten minutes (20s, 2m 30s), then minutes, then hours. */
export const dur = (ms: number): string => {
  const s = ms / 1000
  if (s < 10) return `${s.toFixed(1)}s`
  if (s < 60) return `${Math.round(s)}s`
  if (s < 600) return `${Math.floor(s / 60)}m ${Math.floor(s % 60)}s`
  return s < 3600 ? `${Math.round(s / 60)}m` : `${(s / 3600).toFixed(1)}h`
}
/** A figure Analysis measures, in its unit (a Lab idea's prediction and what was measured after). */
export function metricText(m: AnalysisMetric, n: number): string {
  switch (m.kind) {
    case 'parts':
      return `${fmt(n)} tokens a week`
    case 'slow':
      return `${n} slow frames a week`
    case 'start':
      return dur(n)
    case 'caches':
      return bytes(n)
    case 'startCode':
      return `${Math.round(n)} kB`
    case 'recording':
      return `${n} ${n === 1 ? 'day' : 'days'} recorded`
  }
}
/** A move from one figure to another, the unit said once (25 → 0 slow frames a week; 1.8s → 1.0s). */
export const metricMove = (m: AnalysisMetric, from: number, to: number): string =>
  m.kind === 'parts' ? `${fmt(from)} → ${metricText(m, to)}` : m.kind === 'slow' ? `${from} → ${metricText(m, to)}` : `${metricText(m, from)} → ${metricText(m, to)}`
/** What a Lab idea's figure is, in a few words. */
export function metricName(m: AnalysisMetric): string {
  switch (m.kind) {
    case 'parts':
      return m.label
    case 'slow':
      return `Slow frames on ${pageLabel(m.page)}`
    case 'start':
      return 'Start-up'
    case 'caches':
      return 'Caches'
    case 'startCode':
      return 'Start code'
    case 'recording':
      return 'The app’s record'
  }
}
/** A day of the record (YYYY-MM-DD) as a short date. */
export const dayLabel = (day: string): string => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y!, m! - 1, d!).toLocaleDateString([], { day: 'numeric', month: 'short' })
}

const FEATURE_KIND: Record<string, string> = { workflow: 'Workflows', board: 'Brainstorms', build: 'Build' }
const PAGE: Record<string, string> = { chat: 'Chats', market: 'Market', company: 'Company', project: 'A project’s page', terminal: 'Terminal' }
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** A page, panel or feature as the event record names it (settings:analysis, library:kits, panel:market…). */
export function pageLabel(name: string): string {
  const [a, b = ''] = name.split(':')
  if (a === 'settings') return `Settings › ${NAV.flatMap((g) => g.items).find((i) => i.tab === b)?.label ?? cap(b)}`
  if (a === 'library') return `Library › ${cap(b)}`
  if (a === 'panel') return `${cap(b)} panel`
  if (a === 'feature') return FEATURE_KIND[b] ?? cap(b)
  return PAGE[name] ?? cap(name)
}

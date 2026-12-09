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

/** Numbers as the Analysis page shows them (its sections share these). */
export const fmt = (n: number): string => {
  const a = Math.abs(n)
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${Math.round(a / 1e3)}k` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}k` : String(Math.round(a))
  return n < 0 ? `−${s}` : s
}
export const money = (n: number): string => (n > 0 && n < 0.01 ? '<$0.01' : `$${n >= 100 ? Math.round(n) : n.toFixed(2)}`)
export const pct = (n: number): string => `${Math.round(n * 100)}%`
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

import type { CSSProperties } from 'react'
import { HueIcon, hueStyle, type Look } from './hue'

/**
 * Small charts that show a number instead of saying it (Show before telling): a bar split by state, a ring of how much
 * is done, bars over time, a row of step dots, a bar in a table cell and an icon with its count. Drawn as plain
 * elements and SVG, still at rest; what each part means is in its tooltip.
 */

export interface Slice {
  n: number
  hue: string
  /** what the slice is, shown on hover with its count */
  name: string
}

/** One bar split by state, each part as wide as its share (empty parts left out). */
export function SplitBar({ parts, tall }: { parts: Slice[]; tall?: boolean }): React.JSX.Element | null {
  const shown = parts.filter((p) => p.n > 0)
  if (!shown.length) return null
  return (
    <span className={`viz-split ${tall ? 'tall' : ''}`} role="img" aria-label={shown.map((p) => `${p.n} ${p.name}`).join(', ')}>
      {shown.map((p) => (
        <i key={p.name} style={{ flexGrow: p.n, background: p.hue }} title={`${p.n} ${p.name}`} />
      ))}
    </span>
  )
}

/** A ring of how much of a whole is done. */
export function Ring({ part, whole, size = 40, hue }: { part: number; whole: number; size?: number; hue?: string }): React.JSX.Element {
  const c = 2 * Math.PI * 15
  return (
    <svg className="viz-ring" viewBox="0 0 36 36" width={size} height={size} style={hue ? ({ '--ring': hue } as CSSProperties) : undefined} role="img" aria-label={`${part} of ${whole}`}>
      <circle cx="18" cy="18" r="15" />
      <circle className="on" cx="18" cy="18" r="15" strokeDasharray={`${(Math.min(part, whole) / Math.max(1, whole)) * c} ${c}`} />
    </svg>
  )
}

/** Counts over time as bars, the last one (now) in full colour and empty ones as a faint baseline. */
export function Bars({ values }: { values: number[] }): React.JSX.Element {
  const top = Math.max(1, ...values)
  return (
    <span className="viz-bars" aria-hidden="true">
      {values.map((n, i) => (
        <i key={i} className={i === values.length - 1 ? 'now' : n ? '' : 'none'} style={{ height: `${n ? 20 + (n / top) * 80 : 8}%` }} />
      ))}
    </span>
  )
}

export type DotState = 'done' | 'now' | 'next' | 'failed'

/** A row of steps as dots: done ones ticked, the current one ringed, later ones grey (each step's name on hover). */
export function StepDots({ steps }: { steps: { name: string; state: DotState }[] }): React.JSX.Element {
  return (
    <span className="viz-steps" role="img" aria-label={steps.map((s) => `${s.name}: ${s.state}`).join(', ')}>
      {steps.map((s, i) => (
        <i key={i} className={s.state} title={s.name}>
          {s.state === 'done' && (
            <svg viewBox="0 0 12 12" width="8" height="8" aria-hidden="true">
              <path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </i>
      ))}
    </span>
  )
}

/** A number's share of the largest in its column, as a short bar over it in a table cell (best: green). */
export function CellBar({ value, top, best }: { value: number; top: number; best?: boolean }): React.JSX.Element {
  return (
    <span className={`viz-cell ${best ? 'best' : ''}`} aria-hidden="true">
      <i style={{ width: `${top > 0 ? Math.min(100, (value / top) * 100) : 0}%` }} />
    </span>
  )
}

/** A count with its kind's icon (what it counts on hover). */
export function CountChip({ look, n, name }: { look: Look; n: number; name: string }): React.JSX.Element {
  return (
    <span className="viz-count" style={hueStyle(look.hue)} title={`${n} ${name}`}>
      <HueIcon look={look} size={13} />
      {n}
    </span>
  )
}

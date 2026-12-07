import { gridOf, labelFont, DEVICE_RATIO, type ElementKind, type ProtoElement, type ProtoScreen, type Prototype, type Role } from '../../shared/prototype'

/**
 * How a prototype's pieces are drawn, shared by the prototype itself and the flow's cards (each card shows its screen as
 * it really is, drawn small): kept apart so the flow does not load the whole prototype editor to draw them.
 */

export const DEFAULT_ROLE: Record<ElementKind, Role> = { box: 'card', text: 'text', button: 'cta', image: 'card', player: 'cta', counter: 'text', bar: 'cta' }

/** A small picture (pixel art) is drawn crisp when scaled up. */
export const crisp = (e: React.SyntheticEvent<HTMLImageElement>): void => void e.currentTarget.classList.toggle('crisp', e.currentTarget.naturalWidth <= 256)

/** An element's colours from the palette (bg, surface, accent, text, muted). */
export function look(e: ProtoElement, pal: Prototype['palette']): React.CSSProperties {
  const [, surface, accent, text, muted] = pal
  const role = e.role ?? DEFAULT_ROLE[e.kind]
  if (e.kind === 'bar') return { background: `color-mix(in srgb, ${muted} 35%, transparent)` }
  if (role === 'cta') return { background: accent, color: '#fff' }
  if (role === 'hero') return { background: `color-mix(in srgb, ${accent} 16%, ${surface})`, color: text, fontWeight: 700 }
  if (role === 'card') return { background: surface, color: text, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${muted} 45%, transparent)` }
  if (role === 'danger') return { background: '#d9302c', color: '#fff' }
  if (role === 'muted') return { color: muted }
  return { color: text }
}

/** A label as drawn: a board written as rows is a grid of cells; any other keeps the lines it was written in. */
function Label({ label }: { label: string }): React.JSX.Element {
  const grid = gridOf(label)
  if (!grid) return <span className="pt-label">{label}</span>
  return (
    <span className="pt-grid" style={{ gridTemplateColumns: `repeat(${grid[0]!.length}, 1fr)`, gridTemplateRows: `repeat(${grid.length}, 1fr)` }}>
      {grid.flat().map((c, i) => (
        <span key={i}>{c}</span>
      ))}
    </span>
  )
}

/** One element as drawn, in edit and play alike. value: a counter's number now, or a health bar's level now. */
export function Shape({ e, pal, value, playing, of }: { e: ProtoElement; pal: Prototype['palette']; value?: number; playing: boolean; of?: number }): React.JSX.Element {
  const inner =
    e.kind === 'bar' ? (
      <span className="pt-fill" style={{ width: `${value ?? e.fill ?? 100}%`, background: pal[2], ...(playing && e.drain === 'time' ? { animation: 'pt-drain 15s linear forwards' } : {}) }} />
    ) : e.image ? (
      <img src={e.image} alt="" draggable={false} onLoad={crisp} />
    ) : e.kind === 'counter' ? (
      <span className="pt-label">
        {e.label ? `${e.label} ` : ''}
        <b>
          {value ?? e.count?.from ?? 0}
          {e.count?.on === 'pickup' && of ? ` / ${(e.count.from ?? 0) + e.count.step * of}` : ''}
        </b>
      </span>
    ) : (
      <Label label={e.label} />
    )
  return (
    <span className={`pt-shape k-${e.kind} ${e.image ? 'pic' : ''}`} style={{ ...look(e, pal), fontSize: labelFont(e, e.kind === 'counter' ? 4 : 0) }}>
      {inner}
    </span>
  )
}

/** How many pickups a screen has (a counter of pickups shows "3 / 8"). */
export const pickupsOf = (s: ProtoScreen): number => s.elements.filter((e) => e.job === 'pickup').length

/**
 * A screen as it really is, drawn small and still (a flow card's picture): its painted mockup when it has one on show,
 * else its pieces in the prototype's colours, sized from the box it is given (labels scale with it).
 */
export function ScreenThumb({ screen, proto }: { screen: ProtoScreen; proto: Prototype }): React.JSX.Element {
  const mock = screen.mock && screen.showMock !== false ? screen.mock.image : null
  return (
    <span className="screen-thumb" style={{ background: screen.background ?? proto.palette[0], aspectRatio: String(DEVICE_RATIO[proto.device]), ...(mock ? { backgroundImage: `url(${mock})` } : {}) }}>
      {!mock &&
        screen.elements.map((e) => (
          <span key={e.id} className="screen-thumb-el" style={{ left: `${e.x}%`, top: `${e.y}%`, width: `${e.w}%`, height: `${e.h}%`, ...(e.rot ? { rotate: `${e.rot}deg` } : {}) }}>
            <Shape e={e} pal={proto.palette} playing={false} of={pickupsOf(screen)} />
          </span>
        ))}
    </span>
  )
}

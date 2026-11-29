import { useEffect, useRef, useState } from 'react'
import { SproutBot } from './SproutBot'

/**
 * Plotter's agent on a page: its sprout-bot, which the user can pick up and drag anywhere (the spot is kept), and
 * its speech bubble, opened by a click and placed on whichever side of the bot has room. The bot is a plant: where
 * it rests it stands on a small slice of ground seen from the side like a cut cake (grass, quiet layers of earth, its
 * roots), where little sprouts like its own come up beside it, nearest first, and a flower opens last, as if life
 * spreads from it. It reacts to what is done to it:
 * it sways under the pointer, stretches up when clicked, is pulled up and swings with the drag, and settles with a
 * squash when put down. Carried off, its patch of ground slowly withers away and a new one rises where it lands.
 */

const KEY = 'plotter.agentSpot'
const SIZE = 58
const W = SIZE
const H = Math.round((SIZE * 152) / 118)
const MARGIN = 10
const GAP = 14
/** Where the bot's feet are (its body's bottom edge), and how deep they sink into the ground. */
const FEET = Math.round(((211 - 64) / 152) * H)
const SINK = 0
/** The ground it stands on, seen cut through from the side like a slice of cake: a thin band of grass on top, soft
 * layers of earth below with its roots in them, only a little wider than it. Little sprouts like its own come up
 * beside it. Drawn like the bot itself (flat shapes, no outlines), in quiet colours so it stays in the background. */
const IW = 84
const IH = 24
const CX = IW / 2
/** The top of the grass: the bot stands on it. */
const TOP = 12
const L = 12
const R = IW - 12
/** Room kept under the bot so its ground shows. */
const BELOW = IH - TOP - (H - FEET) - SINK

type Spot = { x: number; y: number }

/** The ground at the bot's feet: forming where it rests, withering where it left. */
type Patch = { id: number; x: number; y: number; leaving: boolean }

/** The little sprouts beside it, in the order they come up: nearest first, then outward; a flower opens last. */
type Shoot = { x: number; size: number; lean: number; at: number; flower?: boolean }
const SHOOTS: Shoot[] = [
  { x: 17, size: 0.8, lean: -8, at: 0.55 },
  { x: 67, size: 0.9, lean: 6, at: 0.7 },
  { x: 9, size: 0.55, lean: -14, at: 1.0 },
  { x: 75, size: 0.9, lean: 10, at: 1.15, flower: true }
]

function Sprout({ s }: { s: Shoot }): React.JSX.Element {
  return (
    <g transform={`translate(${s.x} ${TOP + 0.6}) scale(${s.size}) rotate(${s.lean})`}>
      <g className={`agent-shoot ${s.flower ? 'flower' : ''}`} style={{ ['--at' as string]: `${s.at}s` }}>
        <path d="M0 0 V-9" stroke="#2f9e44" strokeWidth="1.8" strokeLinecap="round" />
        {s.flower ? (
          <g className="agent-bloom" transform="translate(0 -10)">
            {[0, 72, 144, 216, 288].map((a) => (
              <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 2.3} cy={Math.sin((a * Math.PI) / 180) * 2.3} r="1.9" fill="#ffd43b" />
            ))}
            <circle r="1.5" fill="#e8590c" />
          </g>
        ) : (
          <>
            <path d="M-0.6 -4.5 C-2 -8.5 -6 -9.8 -9.5 -9 C-8.5 -5.5 -4.5 -3.8 -0.6 -4.5 Z" fill="#69db7c" />
            <path d="M0.6 -7 C1.8 -11.5 5.5 -14 10 -14 C9.4 -10 5.6 -7.2 0.6 -7 Z" fill="#40c057" />
          </>
        )}
      </g>
    </g>
  )
}

/** A soft wavy line across the slice, for the edge between two layers. */
const seam = (y: number, w: number): string => `M${L} ${y} Q${L + 13} ${y - w} ${CX - 8} ${y} T${CX + 18} ${y} T${R} ${y}`

function Ground({ patch }: { patch: Patch }): React.JSX.Element {
  const clip = `agent-slice-${patch.id}`
  const layer = (top: number, w: number): string => `${seam(top, w)} L${R} ${IH} L${L} ${IH} Z`
  return (
    <svg className={`agent-ground ${patch.leaving ? 'leaving' : ''}`} style={{ left: patch.x, top: patch.y }} viewBox={`0 0 ${IW} ${IH}`} width={IW} height={IH} aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <rect x={L} y={TOP - 1} width={R - L} height={IH - TOP + 1} rx="2.5" />
        </clipPath>
      </defs>
      {/* the slice: grass on top, then layers of earth, its roots reaching down through them */}
      <g className="agent-slice" clipPath={`url(#${clip})`}>
        <rect x={L} y={TOP - 1} width={R - L} height={IH - TOP + 1} fill="#93d27a" />
        <path d={layer(TOP + 2.2, 0.6)} fill="#e4ccb0" />
        <path d={layer(TOP + 5.8, 0.9)} fill="#d6b894" />
        <path d={layer(TOP + 9, 0.7)} fill="#c8a57f" />
        <ellipse cx={L + 9} cy={TOP + 7.5} rx="1.6" ry="1" fill="#efdcc6" />
        <ellipse cx={R - 11} cy={TOP + 10.2} rx="1.3" ry="0.8" fill="#e0c6a7" />
        <ellipse cx={CX + 16} cy={TOP + 4.4} rx="0.9" ry="0.6" fill="#efdcc6" />
        <g className="agent-roots" stroke="#f6ead9" strokeWidth="0.9" strokeLinecap="round" fill="none">
          <path pathLength={1} d={`M${CX} ${TOP + 2} C${CX - 1} ${TOP + 5} ${CX + 1} ${TOP + 8} ${CX - 1} ${IH - 1}`} />
          <path pathLength={1} d={`M${CX - 1} ${TOP + 4} C${CX - 5} ${TOP + 5.5} ${CX - 8} ${TOP + 7} ${CX - 11} ${TOP + 10}`} />
          <path pathLength={1} d={`M${CX} ${TOP + 5} C${CX + 4} ${TOP + 6} ${CX + 7} ${TOP + 8} ${CX + 9} ${TOP + 11}`} />
        </g>
      </g>
      {SHOOTS.map((s) => (
        <Sprout key={s.x} s={s} />
      ))}
    </svg>
  )
}
const patchAt = (s: Spot): { x: number; y: number } => ({ x: s.x + W / 2 - CX, y: s.y + FEET - SINK - TOP })

const corner = (): Spot => ({ x: window.innerWidth - W - 40, y: window.innerHeight - H - BELOW - 12 })
const clamp = (s: Spot): Spot => ({
  x: Math.min(Math.max(MARGIN, s.x), window.innerWidth - W - MARGIN),
  y: Math.min(Math.max(MARGIN, s.y), window.innerHeight - H - BELOW - MARGIN)
})
function savedSpot(): Spot {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Spot | null
    return s && Number.isFinite(s.x) && Number.isFinite(s.y) ? clamp(s) : corner()
  } catch {
    return corner()
  }
}

export function PageAgent({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: React.ReactNode }): React.JSX.Element {
  const [spot, setSpot] = useState<Spot>(savedSpot)
  // how it is being handled: waiting, held up in the air, just dropped, or just clicked
  const [mood, setMood] = useState<'idle' | 'held' | 'landed' | 'hop'>('idle')
  const [tilt, setTilt] = useState(0)
  const drag = useRef<{ dx: number; dy: number; x0: number; y0: number; lastX: number; moved: boolean; at?: Spot } | null>(null)
  const settle = useRef<number | undefined>(undefined)
  // the grass where it rests, and patches it left behind that are withering
  const seq = useRef(1)
  const [patches, setPatches] = useState<Patch[]>(() => [{ id: 0, ...patchAt(savedSpot()), leaving: false }])
  const wither = (): void => {
    setPatches((ps) => ps.map((p) => (p.leaving ? p : { ...p, leaving: true })))
    // gone once it has faded (the fade takes about two seconds)
    window.setTimeout(() => setPatches((ps) => ps.filter((p) => !p.leaving)), 2300)
  }
  const grow = (s: Spot): void => setPatches((ps) => [...ps, { id: seq.current++, ...patchAt(s), leaving: false }])

  // a window made smaller keeps the bot on screen
  useEffect(() => {
    const fit = (): void =>
      setSpot((s) => {
        const c = clamp(s)
        setPatches((ps) => ps.map((p) => (p.leaving ? p : { ...p, ...patchAt(c) })))
        return c
      })
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  useEffect(() => () => window.clearTimeout(settle.current), [])

  const react = (m: 'landed' | 'hop'): void => {
    setMood(m)
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => setMood('idle'), m === 'landed' ? 520 : 420)
  }

  const down = (e: React.PointerEvent<HTMLButtonElement>): void => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { dx: e.clientX - spot.x, dy: e.clientY - spot.y, x0: e.clientX, y0: e.clientY, lastX: e.clientX, moved: false }
  }
  const move = (e: React.PointerEvent<HTMLButtonElement>): void => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return
    if (!d.moved) {
      d.moved = true
      setMood('held')
      wither()
    }
    // it swings the way it is pulled, more the faster it goes
    setTilt(Math.max(-28, Math.min(28, (e.clientX - d.lastX) * 2.2)))
    d.lastX = e.clientX
    d.at = clamp({ x: e.clientX - d.dx, y: e.clientY - d.dy })
    setSpot(d.at)
  }
  const up = (e: React.PointerEvent<HTMLButtonElement>): void => {
    const d = drag.current
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (!d) return
    setTilt(0)
    if (!d.moved) {
      react('hop')
      onToggle()
      return
    }
    react('landed')
    const at = d.at ?? spot
    localStorage.setItem(KEY, JSON.stringify(at))
    grow(at)
  }

  // the bubble goes where there is room: above the bot in the lower half, below it in the upper; toward the middle
  const above = spot.y + H / 2 > window.innerHeight / 2
  const toLeft = spot.x + W / 2 > window.innerWidth / 2
  const bubbleStyle: React.CSSProperties = {
    ...(above ? { bottom: window.innerHeight - spot.y + GAP } : { top: spot.y + H + GAP }),
    ...(toLeft ? { right: Math.max(MARGIN, window.innerWidth - spot.x - W - 6) } : { left: Math.max(MARGIN, spot.x - 6) })
  }

  return (
    <>
      {patches.map((p) => (
        <Ground key={p.id} patch={p} />
      ))}
      {open && (
        <div className={`page-bubble-wrap ${above ? 'above' : 'below'} ${toLeft ? 'to-left' : 'to-right'}`} style={bubbleStyle}>
          {children}
        </div>
      )}
      <button
        className={`page-chat-btn mood-${mood} ${open ? 'open' : ''}`}
        style={{ left: spot.x, top: spot.y, ['--tilt' as string]: `${tilt}deg` }}
        title={open ? 'Close (drag to move)' : 'Ask Plotter about this page (drag to move)'}
        aria-label="Plotter's agent"
        aria-expanded={open}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            react('hop')
            onToggle()
          }
        }}
      >
        <span className="page-chat-body">
          <SproutBot size={SIZE} working={mood === 'held'} className="hello-bot page-chat-bot" />
        </span>
      </button>
    </>
  )
}

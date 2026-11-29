import { useEffect, useRef, useState } from 'react'
import { SproutBot } from './SproutBot'

/**
 * Plotter's agent on a page: its sprout-bot, which the user can pick up and drag anywhere (the spot is kept), and
 * its speech bubble, opened by a click and placed on whichever side of the bot has room. The bot reacts to what
 * is done to it: it bobs while waiting, wiggles under the pointer, lifts and swings with the drag, squashes and
 * bounces when dropped, and hops when clicked. Where it rests a little grass grows at its feet; when it is carried
 * off, that patch slowly withers away, and a new one grows where it is put down.
 */

const KEY = 'plotter.agentSpot'
const SIZE = 58
const W = SIZE
const H = Math.round((SIZE * 152) / 118)
const MARGIN = 10
const GAP = 14

type Spot = { x: number; y: number }

/** A patch of grass at the bot's feet: growing where it rests, withering where it left. */
type Patch = { id: number; x: number; y: number; leaving: boolean }
const BLADES: { x: number; h: number; lean: number; tint: string; delay: number }[] = [
  { x: 6, h: 9, lean: -10, tint: '#8ce99a', delay: 0.5 },
  { x: 12, h: 15, lean: -6, tint: '#51cf66', delay: 0.15 },
  { x: 18, h: 11, lean: 4, tint: '#69db7c', delay: 0.35 },
  { x: 24, h: 18, lean: -2, tint: '#40c057', delay: 0 },
  { x: 30, h: 13, lean: 8, tint: '#51cf66', delay: 0.25 },
  { x: 36, h: 20, lean: 3, tint: '#37b24d', delay: 0.1 },
  { x: 42, h: 12, lean: -7, tint: '#69db7c', delay: 0.4 },
  { x: 48, h: 16, lean: 6, tint: '#40c057', delay: 0.2 },
  { x: 54, h: 10, lean: 11, tint: '#8ce99a', delay: 0.55 },
  { x: 60, h: 7, lean: 14, tint: '#b2f2bb', delay: 0.65 }
]

function Grass({ patch }: { patch: Patch }): React.JSX.Element {
  return (
    <svg className={`agent-grass ${patch.leaving ? 'leaving' : ''}`} style={{ left: patch.x, top: patch.y }} viewBox="0 0 66 24" width={66} height={24} aria-hidden="true">
      <ellipse className="agent-grass-soil" cx="33" cy="22.5" rx="30" ry="2.6" />
      {BLADES.map((b) => (
        <path
          key={b.x}
          className="agent-grass-blade"
          style={{ ['--d' as string]: `${b.delay}s`, transformOrigin: `${b.x}px 23px` }}
          d={`M${b.x - 2} 23 Q${b.x + b.lean / 3} ${23 - b.h * 0.6} ${b.x + b.lean / 2} ${23 - b.h} Q${b.x + 1} ${23 - b.h * 0.45} ${b.x + 2} 23 Z`}
          fill={b.tint}
        />
      ))}
    </svg>
  )
}
const patchAt = (s: Spot): { x: number; y: number } => ({ x: s.x + W / 2 - 33, y: s.y + H - 18 })

const corner = (): Spot => ({ x: window.innerWidth - W - 22, y: window.innerHeight - H - 18 })
const clamp = (s: Spot): Spot => ({
  x: Math.min(Math.max(MARGIN, s.x), window.innerWidth - W - MARGIN),
  y: Math.min(Math.max(MARGIN, s.y), window.innerHeight - H - MARGIN)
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
        <Grass key={p.id} patch={p} />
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

import { useEffect, useRef, useState } from 'react'
import { SproutBot } from './SproutBot'

/**
 * Plotter's agent on a page: its sprout-bot, which the user can pick up and drag anywhere (the spot is kept), and
 * its speech bubble, opened by a click and placed on whichever side of the bot has room. The bot is a plant: where
 * it rests it stands planted on a small ledge, side-on as in a 2D game (a grass cap over its feet, a thin block of
 * dirt with stones), tufts of grass beside it, shorter close to it (it takes the goodness nearby). It reacts to what is done to it:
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
const SINK = 4
/** The ledge it stands on, side-on as in a 2D game: a grass cap over a thin block of dirt, a little wider than it. */
const IW = 92
const IH = 34
const CX = IW / 2
/** Where the grass top is: the bot's feet sink just below it. */
const TOP = 11
/** Room kept under the bot so its ledge shows. */
const BELOW = IH - TOP - (H - FEET) - SINK

type Spot = { x: number; y: number }

/** The ledge at the bot's feet: rising where it rests, withering where it left. */
type Patch = { id: number; x: number; y: number; leaving: boolean }

type Blade = { x: number; h: number; lean: number; tint: string; delay: number }
/** Tufts along the top, none under the bot, shorter close to it (it takes the goodness nearby). */
const TUFTS: Blade[] = (() => {
  const out: Blade[] = []
  const tints = ['#7ccf4a', '#5fb93a', '#94dc5c', '#4ea832']
  for (let x = 5; x <= IW - 5; x += 3.4) {
    const far = Math.abs(x - CX)
    if (far < 15) continue
    const k = Math.round(x * 7)
    const h = 2 + ((far - 15) / (CX - 15)) * 5 + (k % 3) * 0.8
    out.push({ x, h, lean: (k % 7) - 3 + (x < CX ? -1.5 : 1.5), tint: tints[k % tints.length]!, delay: 0.45 + (k % 9) * 0.05 })
  }
  return out
})()
const tuft = (b: Blade): string => `M${b.x - 1.8} ${TOP + 1} Q${b.x + b.lean / 3} ${TOP + 1 - b.h * 0.6} ${b.x + b.lean / 2} ${TOP + 1 - b.h} Q${b.x + 0.8} ${TOP + 1 - b.h * 0.45} ${b.x + 1.8} ${TOP + 1} Z`

/** The grass cap: a flat top, its lower edge hanging over the dirt in scallops. */
const CAP = (() => {
  let d = `M3 ${TOP + 3} Q3 ${TOP} 7 ${TOP} L${IW - 7} ${TOP} Q${IW - 3} ${TOP} ${IW - 3} ${TOP + 3}`
  // the hanging edge, right to left: little drips of turf
  const n = 11
  for (let k = n; k >= 0; k--) {
    const x = 3 + ((IW - 6) * k) / n
    const deep = TOP + 6 + ((k * 5) % 3)
    d += ` Q${(x + 3.5).toFixed(1)} ${deep + 2.5} ${x.toFixed(1)} ${TOP + 5.5}`
  }
  return `${d} Z`
})()

function Ground({ patch }: { patch: Patch }): React.JSX.Element {
  const box = { left: patch.x, top: patch.y }
  return (
    <>
      {/* behind the bot: the dirt block with its stones, and the tufts */}
      <svg className={`agent-ground back ${patch.leaving ? 'leaving' : ''}`} style={box} viewBox={`0 0 ${IW} ${IH}`} width={IW} height={IH} aria-hidden="true">
        <g className="agent-soil">
          <rect x="5" y={TOP + 2} width={IW - 10} height={IH - TOP - 4} rx="7" fill="#8a5a36" stroke="#4e321f" strokeWidth="1.6" />
          <rect x="7" y={IH - 8} width={IW - 14} height="5" rx="3" fill="#6d4529" />
          <ellipse cx="18" cy={TOP + 13} rx="4" ry="2.6" fill="#a8774c" stroke="#5e3d25" strokeWidth="0.9" />
          <ellipse cx={IW - 20} cy={TOP + 11} rx="3.4" ry="2.2" fill="#b08154" stroke="#5e3d25" strokeWidth="0.9" />
          <ellipse cx={CX + 6} cy={TOP + 16} rx="2.6" ry="1.8" fill="#9c6b43" stroke="#5e3d25" strokeWidth="0.8" />
          <circle cx="30" cy={TOP + 18} r="1.3" fill="#5e3d25" />
          <circle cx={IW - 34} cy={TOP + 18} r="1.1" fill="#5e3d25" />
          <circle cx={CX - 10} cy={TOP + 12} r="0.9" fill="#5e3d25" />
        </g>
        {TUFTS.map((b, i) => (
          <path key={i} className="agent-grass-blade" style={{ ['--d' as string]: `${b.delay}s`, transformOrigin: `${b.x}px ${TOP + 1}px` }} d={tuft(b)} fill={b.tint} stroke="#3f8a26" strokeWidth="0.5" />
        ))}
      </svg>
      {/* in front of the bot: the grass cap, over its feet so it stands in the ground */}
      <svg className={`agent-ground front ${patch.leaving ? 'leaving' : ''}`} style={box} viewBox={`0 0 ${IW} ${IH}`} width={IW} height={IH} aria-hidden="true">
        <path className="agent-turf" d={CAP} fill="#6cc443" stroke="#2f7a1f" strokeWidth="1.4" strokeLinejoin="round" />
        <path className="agent-turf" d={`M8 ${TOP + 1.6} L${IW - 8} ${TOP + 1.6}`} stroke="#a6e36f" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </>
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

import { useEffect, useRef, useState } from 'react'
import { SproutBot } from './SproutBot'

/**
 * Plotter's agent on a page: its sprout-bot, which the user can pick up and drag anywhere (the spot is kept), and
 * its speech bubble, opened by a click and placed on whichever side of the bot has room. The bot is a plant: where
 * it rests it stands rooted in a round slice of earth (a grassy top its feet sink into, soil below with its roots),
 * grass growing beside it, shorter close to it (it takes the goodness nearby). It reacts to what is done to it:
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
/** The slice of earth: its box, and where its grassy top is (an ellipse) and how deep its soil goes. */
const IW = 124
const IH = 66
const CX = IW / 2
const TOP = 12
const RX = 52
const RY = 9
/** Room kept under the bot so its ground shows. */
const BELOW = IH - TOP - (H - FEET) - SINK

type Spot = { x: number; y: number }

/** A patch of ground at the bot's feet: rising where it rests, withering where it left. */
type Patch = { id: number; x: number; y: number; leaving: boolean }

type Blade = { x: number; y: number; h: number; lean: number; tint: string; delay: number; front: boolean }
const TINTS = ['#8ce99a', '#69db7c', '#51cf66', '#40c057', '#37b24d']
/** Grass along the rim of the top, none where the bot stands, taller the further from it. */
const BLADES: Blade[] = (() => {
  const out: Blade[] = []
  for (let k = 0; k < 34; k++) {
    const t = (k / 34) * Math.PI * 2 + 0.09
    const x = CX + (RX - 3) * Math.cos(t)
    const front = Math.sin(t) > 0
    const y = TOP + (RY - 2) * Math.sin(t)
    const far = Math.abs(x - CX)
    if (far < 17) continue
    // close to the bot it is barely there; at the edge, full height
    const h = 2.5 + ((far - 17) / (RX - 17)) * 10 + ((k * 7) % 3)
    out.push({ x, y, h, lean: ((k * 37) % 11) - 5 + (x < CX ? -2 : 2), tint: TINTS[(k * 3) % TINTS.length]!, delay: 0.5 + ((k * 13) % 9) * 0.06, front })
  }
  return out
})()
const blade = (b: Blade): string => `M${b.x - 1.6} ${b.y} Q${b.x + b.lean / 3} ${b.y - b.h * 0.6} ${b.x + b.lean / 2} ${b.y - b.h} Q${b.x + 0.8} ${b.y - b.h * 0.45} ${b.x + 1.6} ${b.y} Z`

/** The front rim of the top: drawn over the bot's feet so they sit in the ground, not on it. */
const RIM = (() => {
  const pts: string[] = []
  for (let a = 0; a <= 20; a++) {
    const t = (a / 20) * Math.PI
    pts.push(`${(CX + RX * Math.cos(t)).toFixed(1)},${(TOP + RY * Math.sin(t)).toFixed(1)}`)
  }
  for (let a = 20; a >= 0; a--) {
    const t = (a / 20) * Math.PI
    pts.push(`${(CX + RX * Math.cos(t)).toFixed(1)},${(TOP + 0.6 * Math.sin(t)).toFixed(1)}`)
  }
  return pts.join(' ')
})()

function Ground({ patch }: { patch: Patch }): React.JSX.Element {
  const box = { left: patch.x, top: patch.y }
  const grass = (front: boolean): React.JSX.Element[] =>
    BLADES.filter((b) => b.front === front).map((b, i) => (
      <path key={i} className="agent-grass-blade" style={{ ['--d' as string]: `${b.delay}s`, transformOrigin: `${b.x}px ${b.y}px` }} d={blade(b)} fill={b.tint} />
    ))
  return (
    <>
      {/* behind the bot: the soil slice with its layers, pebbles and the bot's roots, the grassy top, the far grass */}
      <svg className={`agent-ground back ${patch.leaving ? 'leaving' : ''}`} style={box} viewBox={`0 0 ${IW} ${IH}`} width={IW} height={IH} aria-hidden="true">
        <defs>
          <linearGradient id="soil" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#9c6644" />
            <stop offset="0.45" stopColor="#7f5539" />
            <stop offset="1" stopColor="#583a26" />
          </linearGradient>
          <linearGradient id="turf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8ce99a" />
            <stop offset="1" stopColor="#51cf66" />
          </linearGradient>
        </defs>
        <g className="agent-soil">
          <path d={`M${CX - RX} ${TOP} C${CX - RX + 2} ${TOP + 30} ${CX - 28} ${IH - 2} ${CX} ${IH - 2} C${CX + 28} ${IH - 2} ${CX + RX - 2} ${TOP + 30} ${CX + RX} ${TOP} Z`} fill="url(#soil)" />
          <path d={`M${CX - RX + 4} ${TOP + 13} Q${CX} ${TOP + 22} ${CX + RX - 4} ${TOP + 13}`} stroke="#6b4429" strokeWidth="1.4" fill="none" opacity="0.6" />
          <path d={`M${CX - 34} ${TOP + 30} Q${CX} ${TOP + 38} ${CX + 34} ${TOP + 30}`} stroke="#4a2f1f" strokeWidth="1.2" fill="none" opacity="0.5" />
          <ellipse cx={CX - 30} cy={TOP + 20} rx="3.2" ry="2.2" fill="#b08968" />
          <ellipse cx={CX + 33} cy={TOP + 25} rx="2.6" ry="1.8" fill="#a98467" />
          <ellipse cx={CX + 12} cy={TOP + 41} rx="3" ry="2" fill="#8d6b52" />
          <ellipse cx={CX - 16} cy={TOP + 45} rx="2" ry="1.4" fill="#9c7a5f" />
          {/* its roots, holding it in */}
          <g className="agent-roots" stroke="#e6c79c" strokeLinecap="round" fill="none">
            <path d={`M${CX} ${TOP + 3} C${CX - 1} ${TOP + 16} ${CX - 3} ${TOP + 28} ${CX - 2} ${TOP + 42}`} strokeWidth="2.4" />
            <path d={`M${CX - 1} ${TOP + 14} C${CX - 8} ${TOP + 20} ${CX - 16} ${TOP + 24} ${CX - 22} ${TOP + 33}`} strokeWidth="1.6" />
            <path d={`M${CX} ${TOP + 18} C${CX + 7} ${TOP + 24} ${CX + 14} ${TOP + 29} ${CX + 19} ${TOP + 38}`} strokeWidth="1.6" />
            <path d={`M${CX - 2} ${TOP + 30} C${CX - 6} ${TOP + 36} ${CX - 9} ${TOP + 40} ${CX - 11} ${TOP + 46}`} strokeWidth="1.1" />
            <path d={`M${CX - 1} ${TOP + 34} C${CX + 4} ${TOP + 40} ${CX + 6} ${TOP + 44} ${CX + 7} ${TOP + 49}`} strokeWidth="1.1" />
          </g>
        </g>
        <ellipse className="agent-turf" cx={CX} cy={TOP} rx={RX} ry={RY} fill="url(#turf)" />
        {grass(false)}
      </svg>
      {/* in front of the bot: the near rim its feet sink behind, and the near grass */}
      <svg className={`agent-ground front ${patch.leaving ? 'leaving' : ''}`} style={box} viewBox={`0 0 ${IW} ${IH}`} width={IW} height={IH} aria-hidden="true">
        <polygon className="agent-turf" points={RIM} fill="#51cf66" />
        {grass(true)}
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

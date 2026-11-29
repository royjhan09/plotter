import { useEffect, useRef, useState } from 'react'
import { SproutBot } from './SproutBot'
import ledge from '../../assets/agent-ledge.webp'

/**
 * Plotter's agent on a page: its sprout-bot, which the user can pick up and drag anywhere (the spot is kept), and
 * its speech bubble, opened by a click and placed on whichever side of the bot has room. The bot is a plant: where
 * it rests it stands planted on a small hand-painted ledge, side-on as in a 2D game (tufted grass over its feet, a
 * band of earth with stones). It reacts to what is done to it:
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
const SINK = 7
/** The ledge it stands on, side-on as in a 2D game: a hand-painted strip of tufted grass over a band of earth with
 * stones (a 360 by 61 picture), drawn a little wider than the bot. */
const IW = 100
const IH = Math.round((61 * IW) / 360)
const CX = IW / 2
/** Where the grass top is: the bot's feet sink into the grass below it. */
const TOP = 2
/** Room kept under the bot so its ledge shows. */
const BELOW = IH - TOP - (H - FEET) - SINK

type Spot = { x: number; y: number }

/** The ledge at the bot's feet: rising where it rests, withering where it left. */
type Patch = { id: number; x: number; y: number; leaving: boolean }

function Ground({ patch }: { patch: Patch }): React.JSX.Element {
  // in front of the bot, so its feet stand in the grass
  return <img className={`agent-ground ${patch.leaving ? 'leaving' : ''}`} style={{ left: patch.x, top: patch.y }} src={ledge} width={IW} height={IH} alt="" draggable={false} />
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

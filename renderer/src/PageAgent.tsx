import { useEffect, useRef, useState } from 'react'
import { SproutBot } from './SproutBot'

/**
 * Plotter's agent on a page: its sprout-bot, which the user can pick up and drag anywhere (the spot is kept), and
 * its speech bubble, opened by a click and placed on whichever side of the bot has room. The bot reacts to what
 * is done to it: it bobs while waiting, wiggles under the pointer, lifts and swings with the drag, squashes and
 * bounces when dropped, and hops when clicked.
 */

const KEY = 'plotter.agentSpot'
const SIZE = 58
const W = SIZE
const H = Math.round((SIZE * 152) / 118)
const MARGIN = 10
const GAP = 14

type Spot = { x: number; y: number }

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
  const drag = useRef<{ dx: number; dy: number; x0: number; y0: number; lastX: number; moved: boolean } | null>(null)
  const settle = useRef<number | undefined>(undefined)

  // a window made smaller keeps the bot on screen
  useEffect(() => {
    const fit = (): void => setSpot((s) => clamp(s))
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
    }
    // it swings the way it is pulled, more the faster it goes
    setTilt(Math.max(-28, Math.min(28, (e.clientX - d.lastX) * 2.2)))
    d.lastX = e.clientX
    setSpot(clamp({ x: e.clientX - d.dx, y: e.clientY - d.dy }))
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
    setSpot((s) => {
      localStorage.setItem(KEY, JSON.stringify(s))
      return s
    })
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

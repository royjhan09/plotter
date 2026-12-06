import { useEffect, useRef, useState } from 'react'
import { SproutBot } from './SproutBot'

/**
 * Plotter's agent on a page: its sprout-bot, which the user can pick up and drag anywhere (the spot is kept), and
 * its speech bubble, opened by a click and placed on whichever side of the bot has room. The bot is a plant: where
 * it rests it stands on a small mound of earth drawn in its own flat style, where little sprouts like its own come
 * up beside it, nearest first, and a flower opens last, as if life spreads from it. It reacts to what is done to it:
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
const SINK = 2
/** The ground it stands on, drawn like the bot itself (flat shapes, its own greens): a low mound of earth only a
 * little wider than it, and little sprouts like its own coming up beside it. */
const IW = 84
const IH = 20
const CX = IW / 2
/** The top of the mound: the bot's feet sink just below it. */
const TOP = 12
/** Room kept under the bot so its ground shows. */
const BELOW = IH - TOP - (H - FEET) - SINK

type Spot = { x: number; y: number }

/** The ground at the bot's feet: forming where it rests, withering where it left. */
type Patch = { id: number; x: number; y: number; leaving: boolean }

/** The little sprouts beside it, in the order they come up: nearest first, then outward; a flower opens last. */
type Shoot = {
  x: number
  size: number
  lean: number
  at: number
  flower?: boolean
  dy?: number
}
const SHOOTS: Shoot[] = [
  { x: 17, size: 0.8, lean: -8, at: 0.55 },
  { x: 67, size: 0.9, lean: 6, at: 0.7 },
  { x: 11, size: 0.55, lean: -14, at: 1.0, dy: 3 },
  { x: 73, size: 0.85, lean: 10, at: 1.15, flower: true, dy: 2.5 }
]

function Sprout({ s }: { s: Shoot }): React.JSX.Element {
  return (
    <g transform={`translate(${s.x} ${TOP + 1.5 + (s.dy ?? 0)}) scale(${s.size}) rotate(${s.lean})`}>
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

/** The sky behind it: a soft round patch of blue with a sun and two clouds, fading out at its edges (no tile). */
const SKY_W = 104
const SKY_H = 100
/** The sky is a round patch inside its box: centre and radius, a few px clear of every edge. */
const SKY_CX = SKY_W / 2
const SKY_CY = SKY_H * 0.54
const SKY_R = Math.min(SKY_W / 2, SKY_H * 0.46) - 3

function Sky({ patch, inline }: { patch: Patch; inline?: boolean }): React.JSX.Element {
  const id = `agent-sky-${patch.id}`
  return (
    <svg
      className={`agent-sky ${patch.leaving ? 'leaving' : ''} ${inline ? 'inline' : ''}`}
      style={{ left: patch.x + CX - SKY_W / 2, top: patch.y + TOP + 4 - SKY_H }}
      viewBox={`0 0 ${SKY_W} ${SKY_H}`}
      width={SKY_W}
      height={SKY_H}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-blue`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a5d8ff" />
          <stop offset="1" stopColor="#e7f5ff" />
        </linearGradient>
        {/* a true circle wholly inside the box, fading to nothing well before any edge: a fade that meets the box (or
            is cut by a straight band) shows as a square on a dark page, though on white it looked fine */}
        <radialGradient id={`${id}-fade`} gradientUnits="userSpaceOnUse" cx={SKY_CX} cy={SKY_CY} r={SKY_R}>
          <stop offset="0.42" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id={`${id}-mask`}>
          <circle cx={SKY_CX} cy={SKY_CY} r={SKY_R} fill={`url(#${id}-fade)`} />
        </mask>
      </defs>
      {/* nothing is drawn near the box's edges, not even under the mask: while the sky grows or shrinks (scaled), a
          fill that reached the edges showed through there as a thin line on a dark page */}
      <g mask={`url(#${id}-mask)`}>
        <circle cx={SKY_CX} cy={SKY_CY} r={SKY_R} fill={`url(#${id}-blue)`} />
        <circle cx={SKY_W - 26} cy="26" r="8" fill="#ffe066" />
        <path d="M16 40 a5 5 0 0 1 9 -3 a6 6 0 0 1 11 1 a4 4 0 0 1 1 8 h-20 a3.2 3.2 0 0 1 -1 -6 z" fill="#fff" />
        <path d="M62 56 a4 4 0 0 1 7 -2 a5 5 0 0 1 9 1 a3.2 3.2 0 0 1 1 6.4 h-16 a2.6 2.6 0 0 1 -1 -5.4 z" fill="#fff" opacity="0.85" />
      </g>
    </svg>
  )
}

function Ground({ patch, inline }: { patch: Patch; inline?: boolean }): React.JSX.Element {
  return (
    <>
      <Sky patch={patch} inline={inline} />
      <svg
        className={`agent-ground ${patch.leaving ? 'leaving' : ''} ${inline ? 'inline' : ''}`}
        style={{ left: patch.x, top: patch.y }}
        viewBox={`0 0 ${IW} ${IH}`}
        width={IW}
        height={IH}
        aria-hidden="true"
      >
        {/* the mound of earth, spreading out from under its feet */}
        <g className="agent-mound">
          <path d={`M12 ${IH - 2} Q16 ${TOP} 28 ${TOP - 0.5} L56 ${TOP - 0.5} Q68 ${TOP} 72 ${IH - 2} Q${CX} ${IH - 0.5} 12 ${IH - 2} Z`} fill="#9c6640" />
          <path d={`M17 ${IH - 2.6} Q${CX} ${IH - 0.6} 67 ${IH - 2.6} Q${CX} ${IH + 0.6} 17 ${IH - 2.6} Z`} fill="#7a4a2c" />
          <ellipse cx="22" cy={TOP + 3.6} rx="1.8" ry="1.1" fill="#b98258" />
          <ellipse cx="62" cy={TOP + 4} rx="1.3" ry="0.9" fill="#b98258" />
          <path d={`M26 ${TOP} Q${CX} ${TOP - 1.4} 58 ${TOP}`} stroke="#5fb93a" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </g>
        {SHOOTS.map((s) => (
          <Sprout key={s.x} s={s} />
        ))}
      </svg>
    </>
  )
}
/** The middle of the bot's body (its leaves reach further right, so this is left of the middle of its box). */
const BODY_X = ((128 - 74) / 118) * W
const patchAt = (s: Spot): { x: number; y: number } => ({
  x: s.x + BODY_X - CX,
  y: s.y + FEET - SINK - TOP
})

/**
 * The mascot in its own little scene, standing in the page instead of floating over it (the chat's welcome): the same
 * sky behind it and mound of earth with sprouts under it as the agent's, as a still picture. Drawn at the agent's
 * size and scaled to `size` (the bot's width); the child is the bot, drawn at the agent's size (58).
 */
let sceneSeq = 1000
export function MascotScene({ size, children }: { size: number; children: React.ReactNode }): React.JSX.Element {
  const [id] = useState(() => sceneSeq++)
  const k = size / SIZE
  // the bot placed so the sky's top-left corner is the scene's
  const s = { x: SKY_W / 2 - BODY_X, y: SKY_H - FEET + SINK - 4 }
  const patch: Patch = { id, ...patchAt(s), leaving: false }
  const h = Math.max(SKY_H, patch.y + IH)
  return (
    <div className="mascot-scene" style={{ width: SKY_W * k, height: h * k }}>
      <div className="mascot-scene-in" style={{ width: SKY_W, height: h, transform: `scale(${k})` }}>
        <Ground patch={patch} inline />
        <div className="mascot-scene-bot" style={{ left: s.x, top: s.y, width: W }}>
          {children}
        </div>
      </div>
    </div>
  )
}

/** Where the agent may be: the page on screen (the whole window until the page is laid out). */
function area(): { left: number; right: number } {
  const page = document.querySelector('.shell > .market-page, .shell > .settings-page')?.getBoundingClientRect()
  return page && page.width > 0 ? { left: page.left, right: page.right } : { left: 0, right: window.innerWidth }
}
/** A spot kept by the corner it is nearest: how far from that corner's sides, so a window made bigger (maximized)
 *  keeps the bot in its corner instead of leaving it in the middle of the page. */
type Kept = { x: number; y: number; right: boolean; bottom: boolean }
// at first: the page's bottom right
const CORNER: Kept = { x: 40, y: BELOW + 12, right: true, bottom: true }
const clamp = (s: Spot): Spot => {
  const a = area()
  return {
    x: Math.min(Math.max(a.left + MARGIN, s.x), a.right - W - MARGIN),
    y: Math.min(Math.max(MARGIN, s.y), window.innerHeight - H - BELOW - MARGIN)
  }
}
/** The corner a spot on screen is nearest, and how far from it. */
function keep(s: Spot): Kept {
  const a = area()
  const right = s.x + W / 2 > (a.left + a.right) / 2
  const bottom = s.y + H / 2 > window.innerHeight / 2
  return { x: right ? a.right - W - s.x : s.x - a.left, y: bottom ? window.innerHeight - H - BELOW - s.y : s.y, right, bottom }
}
/** Where a kept spot is now, on screen. */
function spotOf(k: Kept): Spot {
  const a = area()
  return clamp({ x: k.right ? a.right - W - k.x : a.left + k.x, y: k.bottom ? window.innerHeight - H - BELOW - k.y : k.y })
}
function savedSpot(): Kept {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Spot & Partial<Kept>) | null
    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y)) return CORNER
    // a spot saved before spots were kept by their corner was where it stood on screen
    return typeof s.right === 'boolean' && typeof s.bottom === 'boolean' ? { x: s.x, y: s.y, right: s.right, bottom: s.bottom } : keep(clamp(s))
  } catch {
    return CORNER
  }
}

export function PageAgent({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: React.ReactNode }): React.JSX.Element {
  // the spot the user left it at; shown kept on screen as the window or page changes size
  const [kept, setKept] = useState<Kept>(savedSpot)
  const keptRef = useRef(kept)
  keptRef.current = kept
  const setSpot = (at: Spot): void => setKept(keep(at))
  const [, setRoom] = useState(0)
  useEffect(() => {
    const again = (): void => setRoom((n) => n + 1)
    const page = document.querySelector('.shell > .market-page, .shell > .settings-page')
    const ro = new ResizeObserver(again)
    if (page) ro.observe(page)
    window.addEventListener('resize', again)
    return () => (ro.disconnect(), window.removeEventListener('resize', again))
  }, [])
  const spot = spotOf(kept)
  // how it is being handled: waiting, held up in the air, just dropped, or just clicked
  const [mood, setMood] = useState<'idle' | 'held' | 'landed' | 'hop'>('idle')
  // while held, once a frame: it follows the pointer softly (so it has a little weight, and a shaky hand does not shake
  // it), and swings like a pendulum toward the way it moves, settling when it stops
  const swingEl = useRef<HTMLSpanElement>(null)
  const swing = useRef({ angle: 0, spin: 0, pull: 0, x: 0, y: 0, frame: 0 })
  const drag = useRef<{
    dx: number
    dy: number
    x0: number
    y0: number
    moved: boolean
    at?: Spot
  } | null>(null)
  const settle = useRef<number | undefined>(undefined)
  // the grass where it rests, and patches it left behind that are withering
  const seq = useRef(1)
  const [patches, setPatches] = useState<Patch[]>(() => [{ id: 0, ...patchAt(spotOf(savedSpot())), leaving: false }])
  const wither = (): void => {
    setPatches((ps) => ps.map((p) => (p.leaving ? p : { ...p, leaving: true })))
    // gone once it has faded (the fade takes about two seconds)
    window.setTimeout(() => setPatches((ps) => ps.filter((p) => !p.leaving)), 2300)
  }
  const grow = (s: Spot): void => setPatches((ps) => [...ps, { id: seq.current++, ...patchAt(s), leaving: false }])

  // a window made smaller keeps the bot on screen
  useEffect(() => {
    const fit = (): void =>
      setPatches((ps) => ps.map((p) => (p.leaving ? p : { ...p, ...patchAt(spotOf(keptRef.current)) })))
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  useEffect(
    () => () => {
      window.clearTimeout(settle.current)
      cancelAnimationFrame(swing.current.frame)
    },
    []
  )

  const swingStep = (): void => {
    const w = swing.current
    const to = drag.current?.at
    if (to) {
      const x = w.x + (to.x - w.x) * 0.25
      const y = w.y + (to.y - w.y) * 0.25
      w.pull = w.pull * 0.8 + (x - w.x) * 0.2
      if (Math.abs(x - w.x) + Math.abs(y - w.y) > 0.05) setSpot({ x, y })
      w.x = x
      w.y = y
    }
    const target = Math.max(-18, Math.min(18, w.pull * 1.8))
    w.spin = w.spin * 0.8 + (target - w.angle) * 0.08
    w.angle += w.spin
    swingEl.current?.style.setProperty('--tilt', `${w.angle.toFixed(2)}deg`)
    w.frame = requestAnimationFrame(swingStep)
  }
  const swingStop = (): void => {
    const w = swing.current
    cancelAnimationFrame(w.frame)
    Object.assign(w, { angle: 0, spin: 0, pull: 0, frame: 0 })
    swingEl.current?.style.setProperty('--tilt', '0deg')
  }

  const react = (m: 'landed' | 'hop'): void => {
    setMood(m)
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => setMood('idle'), m === 'landed' ? 520 : 420)
  }

  const down = (e: React.PointerEvent<HTMLButtonElement>): void => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      dx: e.clientX - spot.x,
      dy: e.clientY - spot.y,
      x0: e.clientX,
      y0: e.clientY,
      moved: false
    }
  }
  const move = (e: React.PointerEvent<HTMLButtonElement>): void => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return
    if (!d.moved) {
      d.moved = true
      setMood('held')
      wither()
      Object.assign(swing.current, { x: spot.x, y: spot.y })
      swing.current.frame = requestAnimationFrame(swingStep)
    }
    // where it is headed: it gets there over a few frames
    d.at = clamp({ x: e.clientX - d.dx, y: e.clientY - d.dy })
  }
  const up = (e: React.PointerEvent<HTMLButtonElement>): void => {
    const d = drag.current
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (!d) return
    swingStop()
    // a pointer leaves no keyboard focus behind (else the next key press draws the focus ring around it)
    e.currentTarget.blur()
    if (!d.moved) {
      react('hop')
      onToggle()
      return
    }
    react('landed')
    const at = d.at ?? spot
    setSpot(at)
    localStorage.setItem(KEY, JSON.stringify(keep(at)))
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
      {/* the ground it rests on is always under it, wherever it is shown (patches it left behind stay put as they wither) */}
      {patches.map((p) => (
        <Ground key={p.id} patch={p.leaving ? p : { ...p, ...patchAt(spot) }} />
      ))}
      {open && (
        <div className={`page-bubble-wrap ${above ? 'above' : 'below'} ${toLeft ? 'to-left' : 'to-right'}`} style={bubbleStyle}>
          {children}
        </div>
      )}
      <button
        className={`page-chat-btn mood-${mood} ${open ? 'open' : ''}`}
        style={{
          left: spot.x,
          top: spot.y
        }}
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
          <span className="page-chat-swing" ref={swingEl}>
            <SproutBot size={SIZE} working={mood === 'held'} className="hello-bot page-chat-bot" />
          </span>
        </span>
      </button>
    </>
  )
}

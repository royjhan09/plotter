import { useEffect, useRef, useState } from 'react'

/**
 * The mascot's own little world, growing while you are away (the chat's welcome). Left alone, the soft round patch of
 * sky behind it widens, a stage at a time, in its own style: more of the same white clouds come into it, its sun moves
 * out with its edge, and its mound of earth runs out to the sides with sprouts and flowers like its own. It stops one
 * stage short of filling the space: a wide round sky behind the mascot, never the whole top (the top bar and the corners
 * stay as they are). Only above the line: nothing is drawn under it. Anything you do (move, type, scroll) folds it back.
 */

/** Seconds of quiet before it starts growing, and between stages. */
const START = 30
const STEP = 20
// the last size (SKY[5]) filled the whole top, the top bar too: it grows only as far as the one before
export const IDLE_STAGES = 4

/** How far the world has grown: 0 while you are busy, up to IDLE_STAGES after a long quiet. */
export function useIdleStage(on: boolean): number {
  const [stage, setStage] = useState(0)
  const last = useRef(Date.now())
  useEffect(() => {
    if (!on) {
      setStage(0)
      return
    }
    last.current = Date.now()
    const busy = (): void => {
      last.current = Date.now()
      setStage((s) => (s ? 0 : s))
    }
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    for (const e of events) window.addEventListener(e, busy, { passive: true })
    const t = window.setInterval(() => {
      const quiet = (Date.now() - last.current) / 1000
      const s = quiet < START ? 0 : Math.min(IDLE_STAGES, 1 + Math.floor((quiet - START) / STEP))
      setStage((x) => (x === s ? x : s))
    }, 1000)
    return () => {
      for (const e of events) window.removeEventListener(e, busy)
      window.clearInterval(t)
    }
  }, [on])
  return stage
}

/** Where it grows from, in the world's box: the small sky's middle and size, the mound's top and width, the welcome line. */
type Anchor = { cx: number; cy: number; sky: number; mound: number; moundTop: number; moundH: number; line: number; w: number }

function anchorIn(world: HTMLElement): Anchor | null {
  const pane = world.parentElement
  const sky = pane?.querySelector('.hello .agent-sky.inline')
  const earth = pane?.querySelector('.hello .agent-ground.inline')
  const title = pane?.querySelector('.hello h2')
  if (!sky || !earth || !title) return null
  const b = world.getBoundingClientRect()
  const s = sky.getBoundingClientRect()
  const e = earth.getBoundingClientRect()
  const t = title.getBoundingClientRect()
  // the mound is drawn in the lower part of its box: its top (the grass line) is a little above the box's middle
  return { cx: s.left + s.width / 2 - b.left, cy: s.top + s.height / 2 - b.top, sky: s.width, mound: e.width * 0.75, moundTop: e.top + e.height * 0.55 - b.top, moundH: e.height * 0.42, line: Math.min(t.top - b.top - 6, e.top + e.height * 0.97 - b.top), w: b.width }
}

/** How big the sky is at each stage (times the small one), and how far the mound runs to each side (px). */
const SKY = [1, 2.1, 3.6, 6, 10, 26]
const REACH = [0, 0, 150, 300, 560, 4000]

/** More of the small sky's clouds, by stage, placed in parts of the sky's radius from its middle. */
const CLOUDS = [
  { s: 1, dx: -0.62, dy: -0.38, w: 1.1 },
  { s: 1, dx: 0.5, dy: 0.05, w: 0.8 },
  { s: 2, dx: -0.3, dy: -0.62, w: 1.3 },
  { s: 2, dx: 0.72, dy: -0.5, w: 1 },
  { s: 3, dx: -0.8, dy: -0.12, w: 1.5 },
  { s: 3, dx: 0.2, dy: -0.82, w: 1.2 },
  { s: 4, dx: -0.55, dy: -0.75, w: 1.6 },
  { s: 4, dx: 0.88, dy: -0.2, w: 1.3 },
  { s: 5, dx: -0.95, dy: -0.55, w: 1.8 },
  { s: 5, dx: 0.45, dy: -0.92, w: 1.5 }
]

/** Sprouts like its own along the mound, and flowers like its one, by distance from the middle (px; both sides). */
const SHOOTS = [70, 105, 150, 200, 255, 320, 390, 470, 560, 660, 770, 890]
const FLOWERS = [128, 230, 345, 505, 715]
/** Tall sprouts standing like trees at the end. */
const TALL = [{ x: 0.36, h: 1 }, { x: 0.47, h: 0.7 }]

const ink = { stem: '#2f9e44', leaf: '#69db7c', leaf2: '#40c057' }

function Shoot({ size, lean }: { size: number; lean: number }): React.JSX.Element {
  return (
    <svg viewBox="-11 -15 22 16" width={size * 1.4} height={size} aria-hidden="true" style={{ transform: `rotate(${lean}deg)` }}>
      <path d="M0 0 V-9" stroke={ink.stem} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M-0.6 -4.5 C-2 -8.5 -6 -9.8 -9.5 -9 C-8.5 -5.5 -4.5 -3.8 -0.6 -4.5 Z" fill={ink.leaf} />
      <path d="M0.6 -7 C1.8 -11.5 5.5 -14 10 -14 C9.4 -10 5.6 -7.2 0.6 -7 Z" fill={ink.leaf2} />
    </svg>
  )
}

function Flower({ size }: { size: number }): React.JSX.Element {
  return (
    <svg viewBox="-5 -14 10 15" width={size * 0.66} height={size} aria-hidden="true">
      <path d="M0 0 V-8" stroke={ink.stem} strokeWidth="1.6" strokeLinecap="round" />
      {[0, 72, 144, 216, 288].map((a) => (
        <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 2.3} cy={-10 + Math.sin((a * Math.PI) / 180) * 2.3} r="1.9" fill="#ffd43b" />
      ))}
      <circle cy="-10" r="1.5" fill="#e8590c" />
    </svg>
  )
}

/** The small sky's cloud, as it is drawn there. */
function Cloud({ w }: { w: number }): React.JSX.Element {
  return (
    <svg viewBox="14 32 26 17" width={w} height={(w * 17) / 26} aria-hidden="true">
      <path d="M16 40 a5 5 0 0 1 9 -3 a6 6 0 0 1 11 1 a4 4 0 0 1 1 8 h-20 a3.2 3.2 0 0 1 -1 -6 z" fill="#fff" />
    </svg>
  )
}

export function IdleWorld({ stage }: { stage: number }): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const [a, setA] = useState<Anchor | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = (): void => setA(anchorIn(el))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    const t = window.setTimeout(measure, 400)
    return () => {
      ro.disconnect()
      window.clearTimeout(t)
    }
  }, [stage])
  const d = a ? a.sky * (SKY[stage] ?? 1) : 0
  const r = d / 2
  const reach = REACH[stage] ?? 0
  const k = a ? a.sky / 104 : 1
  // the clouds and the sun spread with the sky, but stay where they can be seen
  const rx = a ? Math.min(r, a.w / 2 - 30) : 0
  const ry = a ? Math.min(r, a.cy - 20) : 0
  return (
    <div ref={box} className={`idle-world stage-${stage}`} aria-hidden="true" style={a ? { height: Math.max(0, a.line) } : undefined}>
      {a && (
        <>
          {/* the small sky, wider: the same blue, fading out at its edge */}
          <div className="iw-sky" style={{ left: a.cx - r, top: a.cy - r, width: d, height: d }} />
          <div className="iw-sun" style={{ left: a.cx + rx * 0.62 - 8 * k * (1 + stage * 0.18), top: a.cy - ry * 0.68 - 8 * k * (1 + stage * 0.18), width: 16 * k * (1 + stage * 0.18) }} />
          {CLOUDS.map((c, i) => (
            <div key={i} className={`iw-cloud ${stage >= c.s ? 'on' : ''}`} style={{ left: a.cx + c.dx * rx, top: a.cy + c.dy * ry, ['--d' as string]: `${12 + i * 2.3}s` }}>
              <Cloud w={26 * k * c.w} />
            </div>
          ))}
          {/* the mound, running out to the sides with its sprouts and flowers */}
          <div className="iw-mound" style={{ left: a.cx - a.mound / 2 - reach, top: a.moundTop, width: a.mound + reach * 2, height: a.moundH }} />
          {SHOOTS.flatMap((x, i) =>
            [-1, 1].map((side) => (
              <div key={`${i}${side}`} className={`iw-shoot ${reach > x + 10 ? 'on' : ''}`} style={{ left: a.cx + side * x, top: a.moundTop + 2, ['--delay' as string]: `${(i % 4) * 0.18}s` }}>
                <Shoot size={(9 + (i % 3) * 3) * k} lean={side * (6 + (i % 4) * 4)} />
              </div>
            ))
          )}
          {FLOWERS.flatMap((x, i) =>
            [-1, 1].map((side) => (
              <div key={`f${i}${side}`} className={`iw-shoot ${reach > x + 10 ? 'on' : ''}`} style={{ left: a.cx + side * (x + side * 6), top: a.moundTop + 2, ['--delay' as string]: `${0.3 + (i % 3) * 0.2}s` }}>
                <Flower size={14 * k} />
              </div>
            ))
          )}
          {TALL.flatMap((t, i) =>
            [-1, 1].map((side) => (
              <div key={`t${i}${side}`} className={`iw-shoot tall ${stage >= 5 ? 'on' : ''}`} style={{ left: `calc(${a.cx}px + ${side * t.x * 100}%)`, top: a.moundTop + 2, ['--delay' as string]: `${0.4 + i * 0.3}s` }}>
                <Shoot size={Math.min(a.moundTop * 0.7, 110 * t.h)} lean={side * 5} />
              </div>
            ))
          )}
        </>
      )}
    </div>
  )
}

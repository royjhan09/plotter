import type { Controls, Job, ProtoElement, ProtoScreen } from './prototype'

/**
 * A prototype's game screen, played for real: the player runs and jumps under gravity (or walks in four directions,
 * seen from above), stands on and bumps into solids, collects pickups, is hurt by hazards and wins at a goal; things
 * set to patrol move back and forth and carry a player standing on them. Pure (no screen): the play panel steps it
 * once a frame and draws what it says, and the tests step it by hand.
 *
 * Positions are pixels of the screen as shown (the screen is rarely square); speeds are in screen heights a second,
 * so the game feels the same at any size.
 */

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Body {
  id: string
  job: Job
  /** where it was placed (px) */
  home: Rect
  /** moves back and forth (motion: patrol) */
  patrol: boolean
  /** how far it is from home now (px, patrol only) */
  dx: number
  /** a pickup already collected */
  gone?: boolean
  /** where a goal leads (a screen id) */
  link?: string
}

export interface Game {
  W: number
  H: number
  controls: Controls
  player: Rect & { id: string; home: Rect; vx: number; vy: number; grounded: boolean; coyote: number; buffer: number; facing: 1 | -1; hurtFor: number; link?: string }
  bodies: Body[]
  t: number
  /** the health bar's level (0–100), or null when the screen has none (one hit loses) */
  health: number | null
  picked: number
  pickups: number
  outcome: null | { won: true; link?: string } | { won: false; link?: string }
}

export interface Input {
  left: boolean
  right: boolean
  up: boolean
  down: boolean
  /** jump held (to jump higher), and pressed since the last step */
  jump: boolean
  jumped: boolean
}

export type GameEvent = { type: 'pickup'; id: string } | { type: 'hurt'; id: string } | { type: 'jump' } | { type: 'won'; link?: string } | { type: 'lost'; link?: string }

/** How it feels, in screen heights (u) a second: tuned so a jump clears about a fifth of the screen. */
export const FEEL = {
  run: 0.62,
  groundAccel: 6,
  airAccel: 3.6,
  gravity: 3.3,
  jump: 1.18,
  /** letting go of jump early cuts the rise to this speed, for short hops */
  jumpCut: 0.45,
  maxFall: 1.6,
  /** a jump still works this long after running off a ledge, or when pressed this long before landing */
  coyote: 0.1,
  buffer: 0.12,
  walk: 0.55,
  /** a hit takes this much health, then the player blinks safe for a moment and is knocked back */
  hit: 34,
  safeFor: 1,
  knock: 0.6,
  /** patrols swing this far either side (share of the width) over this many seconds */
  patrolReach: 0.08,
  patrolPeriod: 4
}

/** Touching by more than a hair (a player standing exactly on a ledge is not inside it). */
const E = 0.01
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w - E && a.x + a.w > b.x + E && a.y < b.y + b.h - E && a.y + a.h > b.y + E
const at = (b: Body): Rect => ({ x: b.home.x + b.dx, y: b.home.y, w: b.home.w, h: b.home.h })
const rectOf = (e: ProtoElement, W: number, H: number): Rect => ({ x: (e.x / 100) * W, y: (e.y / 100) * H, w: (e.w / 100) * W, h: (e.h / 100) * H })

/** A game screen ready to play: its player, everything with a job, and the health bar if it has one. */
export function makeGame(screen: ProtoScreen, W: number, H: number): Game | null {
  const p = screen.elements.find((e) => e.kind === 'player')
  if (!p) return null
  const bodies: Body[] = screen.elements
    .filter((e) => e.job && e.kind !== 'player')
    .map((e) => ({ id: e.id, job: e.job!, home: rectOf(e, W, H), patrol: e.motion === 'patrol', dx: 0, ...(e.link ? { link: e.link } : {}) }))
  const health = screen.elements.find((e) => e.kind === 'bar' && e.drain === 'hit')
  const home = rectOf(p, W, H)
  const g: Game = {
    W,
    H,
    controls: p.controls ?? 'platformer',
    player: { id: p.id, ...home, home, vx: 0, vy: 0, grounded: false, coyote: 0, buffer: 0, facing: 1, hurtFor: 0, ...(p.link ? { link: p.link } : {}) },
    bodies,
    t: 0,
    health: health ? (health.fill ?? 100) : null,
    picked: 0,
    pickups: bodies.filter((b) => b.job === 'pickup').length,
    outcome: null
  }
  // placed overlapping a solid (feet sunk into the ground): it starts standing on top of it
  for (const b of bodies) {
    if (b.job !== 'solid' || !overlap(g.player, b.home)) continue
    g.player.y = b.home.y - g.player.h
    g.player.grounded = true
  }
  return g
}

/** The window changed size: everything keeps its place on the screen. */
export function resizeGame(g: Game, W: number, H: number): void {
  if (!g.W || !g.H || (W === g.W && H === g.H)) return
  const kx = W / g.W
  const ky = H / g.H
  const scale = (r: Rect): Rect => ({ x: r.x * kx, y: r.y * ky, w: r.w * kx, h: r.h * ky })
  const p = g.player
  Object.assign(p, scale(p))
  p.home = scale(p.home)
  p.vx *= kx
  p.vy *= ky
  for (const b of g.bodies) {
    b.home = scale(b.home)
    b.dx *= kx
  }
  g.W = W
  g.H = H
}

/** Whether nothing would change if it stepped now with no keys held (the loop can sleep until a key is pressed). */
export function settled(g: Game): boolean {
  const p = g.player
  return !!g.outcome || (p.vx === 0 && p.vy === 0 && p.hurtFor <= 0 && (g.controls === 'topdown' || p.grounded) && !g.bodies.some((b) => b.patrol))
}

/** One step of play (dt in seconds, at most a thirtieth). Changes the game and says what happened. */
export function stepGame(g: Game, input: Input, dt: number): GameEvent[] {
  if (g.outcome) return []
  dt = Math.min(dt, 1 / 30)
  const u = g.H
  const p = g.player
  const events: GameEvent[] = []
  g.t += dt

  // patrols move, carrying a player who stands on one
  for (const b of g.bodies) {
    if (!b.patrol) continue
    const was = b.dx
    b.dx = Math.sin((g.t / FEEL.patrolPeriod) * Math.PI * 2) * FEEL.patrolReach * g.W
    if (b.job === 'solid' && g.controls === 'platformer' && p.grounded) {
      const r = at(b)
      const onIt = Math.abs(p.y + p.h - r.y) < 1.5 && p.x + p.w > r.x - (b.dx - was) && p.x < r.x + r.w - (b.dx - was)
      if (onIt) p.x += b.dx - was
    }
  }
  const solids = g.bodies.filter((b) => b.job === 'solid').map(at)
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  if (dir) p.facing = dir > 0 ? 1 : -1

  if (g.controls === 'topdown') {
    const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0)
    const k = dir && dy ? Math.SQRT1_2 : 1
    p.vx = dir * FEEL.walk * u * k
    p.vy = dy * FEEL.walk * u * k
  } else {
    // run: ease toward the speed asked for (quicker on the ground than in the air)
    const want = dir * FEEL.run * u
    const acc = (p.grounded ? FEEL.groundAccel : FEEL.airAccel) * u * dt
    p.vx += Math.max(-acc, Math.min(acc, want - p.vx))
    if (Math.abs(p.vx) < 0.5 && !dir) p.vx = 0
    // jump: from the ground, a moment after leaving it, or pressed a moment before landing
    p.coyote = p.grounded ? FEEL.coyote : Math.max(0, p.coyote - dt)
    p.buffer = input.jumped ? FEEL.buffer : Math.max(0, p.buffer - dt)
    if (p.buffer > 0 && p.coyote > 0) {
      p.vy = -FEEL.jump * u
      p.buffer = 0
      p.coyote = 0
      p.grounded = false
      events.push({ type: 'jump' })
    }
    if (!input.jump && p.vy < -FEEL.jumpCut * u) p.vy = -FEEL.jumpCut * u
    p.vy = Math.min(FEEL.maxFall * u, p.vy + FEEL.gravity * u * dt)
  }

  // move one way at a time, stopping at solids and at the screen's sides
  p.x += p.vx * dt
  for (const s of solids) {
    if (!overlap(p, s)) continue
    if (p.vx > 0 || (p.vx === 0 && p.x + p.w / 2 < s.x + s.w / 2)) p.x = s.x - p.w
    else p.x = s.x + s.w
    p.vx = 0
  }
  if (p.x < 0 || p.x + p.w > g.W) {
    p.x = Math.max(0, Math.min(g.W - p.w, p.x))
    p.vx = 0
  }
  p.y += p.vy * dt
  p.grounded = false
  for (const s of solids) {
    if (!overlap(p, s)) continue
    if (p.vy > 0 || (p.vy === 0 && p.y + p.h / 2 < s.y + s.h / 2)) {
      p.y = s.y - p.h
      if (g.controls === 'platformer') p.grounded = true
    } else p.y = s.y + s.h
    p.vy = 0
  }
  if (p.y < 0) {
    p.y = 0
    p.vy = 0
  }
  if (g.controls === 'topdown' && p.y + p.h > g.H) {
    p.y = g.H - p.h
    p.vy = 0
  }

  // what it touches now
  p.hurtFor = Math.max(0, p.hurtFor - dt)
  for (const b of g.bodies) {
    if (b.job === 'solid' || b.gone || !overlap(p, at(b))) continue
    if (b.job === 'pickup') {
      b.gone = true
      g.picked++
      events.push({ type: 'pickup', id: b.id })
    } else if (b.job === 'goal') {
      g.outcome = { won: true, ...(b.link ? { link: b.link } : {}) }
      events.push({ type: 'won', ...(b.link ? { link: b.link } : {}) })
      return events
    } else if (b.job === 'hazard' && p.hurtFor <= 0) {
      if (g.health !== null && g.health - FEEL.hit > 0) {
        g.health -= FEEL.hit
        p.hurtFor = FEEL.safeFor
        p.vx = -p.facing * FEEL.knock * u * 0.6
        if (g.controls === 'platformer') p.vy = -FEEL.knock * u
        events.push({ type: 'hurt', id: b.id })
      } else {
        if (g.health !== null) g.health = 0
        return lose(g, events)
      }
    }
  }
  // fell off the bottom
  if (g.controls === 'platformer' && p.y > g.H) return lose(g, events)
  return events
}

function lose(g: Game, events: GameEvent[]): GameEvent[] {
  const link = g.player.link
  g.outcome = { won: false, ...(link ? { link } : {}) }
  events.push({ type: 'lost', ...(link ? { link } : {}) })
  return events
}

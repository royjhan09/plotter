import { describe, expect, it } from 'vitest'
import { makeGame, settled, stepGame, type Game, type Input } from './protoGame'
import type { ProtoElement, ProtoScreen } from './prototype'

/** A game screen 1000×500 px: % positions, so x 10 = 100 px across and y 10 = 50 px down. */
const W = 1000
const H = 500
const el = (e: Partial<ProtoElement> & Pick<ProtoElement, 'id' | 'kind' | 'x' | 'y' | 'w' | 'h'>): ProtoElement => ({ label: '', ...e })
const screen = (elements: ProtoElement[]): ProtoScreen => ({ id: 's', name: 'Level', kind: 'game', elements })
const none: Input = { left: false, right: false, up: false, down: false, jump: false, jumped: false }
const run = (g: Game, input: Partial<Input>, seconds: number): string[] => {
  const seen: string[] = []
  for (let t = 0; t < seconds; t += 1 / 60) for (const e of stepGame(g, { ...none, ...input }, 1 / 60)) seen.push(e.type)
  return seen
}
const ground = el({ id: 'ground', kind: 'box', x: 0, y: 80, w: 100, h: 20, job: 'solid' })
const hero = el({ id: 'hero', kind: 'player', x: 10, y: 70, w: 4, h: 10 })

describe('a game screen played for real', () => {
  it('stands on solid ground instead of falling through it, and sleeps there', () => {
    const g = makeGame(screen([ground, hero]), W, H)!
    run(g, {}, 1)
    expect(g.player.y + g.player.h).toBeCloseTo(400, 3)
    expect(g.player.grounded).toBe(true)
    expect(settled(g)).toBe(true)
  })
  it('jumps up onto a ledge but cannot walk through a wall', () => {
    const ledge = el({ id: 'ledge', kind: 'box', x: 20, y: 65, w: 20, h: 4, job: 'solid' })
    const g = makeGame(screen([ground, ledge, hero]), W, H)!
    run(g, { right: true, jump: true, jumped: true }, 0.02)
    run(g, { right: true, jump: true }, 0.9)
    expect(g.player.y + g.player.h).toBeCloseTo(325, 0) // on the ledge (65% of 500)
    const wall = el({ id: 'wall', kind: 'box', x: 30, y: 0, w: 5, h: 80, job: 'solid' })
    const g2 = makeGame(screen([ground, wall, hero]), W, H)!
    run(g2, { right: true }, 2)
    expect(g2.player.x + g2.player.w).toBeLessThanOrEqual(300.01)
  })
  it('collects pickups once each, wins at the goal, and is hurt by hazards', () => {
    const coin = el({ id: 'coin', kind: 'text', x: 18, y: 72, w: 3, h: 5, job: 'pickup' })
    const flag = el({ id: 'flag', kind: 'text', x: 40, y: 70, w: 3, h: 10, job: 'goal', link: 'win' })
    const g = makeGame(screen([ground, hero, coin, flag]), W, H)!
    const seen = run(g, { right: true }, 3)
    expect(seen.filter((s) => s === 'pickup')).toHaveLength(1)
    expect(g.picked).toBe(1)
    expect(g.outcome).toEqual({ won: true, link: 'win' })
    const spike = el({ id: 'spike', kind: 'text', x: 20, y: 75, w: 3, h: 5, job: 'hazard' })
    const health = el({ id: 'hp', kind: 'bar', x: 0, y: 0, w: 20, h: 4, fill: 100, drain: 'hit' })
    const g2 = makeGame(screen([ground, { ...hero, link: 'over' }, spike, health]), W, H)!
    expect(run(g2, { right: true }, 0.5)).toContain('hurt')
    expect(g2.health).toBe(66)
    expect(g2.outcome).toBeNull()
    const g3 = makeGame(screen([ground, { ...hero, link: 'over' }, spike]), W, H)!
    run(g3, { right: true }, 0.5)
    expect(g3.outcome).toEqual({ won: false, link: 'over' })
  })
  it('loses by falling off the bottom, and walks freely in four directions seen from above', () => {
    const g = makeGame(screen([el({ ...ground, w: 20 }), hero]), W, H)!
    expect(run(g, { right: true }, 3)).toContain('lost')
    const g2 = makeGame(screen([{ ...hero, controls: 'topdown' }]), W, H)!
    run(g2, { up: true }, 0.5)
    expect(g2.player.y).toBeLessThan(350)
    run(g2, {}, 0.5)
    expect(settled(g2)).toBe(true)
  })
})

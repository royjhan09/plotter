import { describe, expect, it } from 'vitest'
import { applyFlowOps, compactFlow, gapSize, gapText, layoutFlow, newFlow, protoGap } from './flow'
import { applyProtoOps, newPrototype } from './prototype'

/** A game's flow, as the AI draws it from a brainstorm. */
const game = (): ReturnType<typeof newFlow> =>
  applyFlowOps(newFlow('Slime run'), [
    { op: 'add_screen', id: 'title', name: 'Title', kind: 'app', note: 'logo, Play, Settings' },
    { op: 'add_screen', id: 'lvl', name: 'Level 1', kind: 'game' },
    { op: 'add_screen', id: 'pause', name: 'Pause', kind: 'app' },
    { op: 'add_screen', id: 'over', name: 'Game Over', kind: 'app' },
    { op: 'link', from: 'Title', to: 'Level 1', action: 'click Play' },
    { op: 'link', from: 'Level 1', to: 'Pause', action: 'press Esc' },
    { op: 'link', from: 'Pause', to: 'Level 1', action: 'Resume' },
    { op: 'link', from: 'Level 1', to: 'Game Over', action: 'lose all health' },
    { op: 'link', from: 'Game Over', to: 'Title', action: 'Try again' }
  ])

describe('a project flow', () => {
  it('draws screens and the ways between them, starting at the first', () => {
    const f = game()
    expect(f.start).toBe('title')
    expect(f.links).toHaveLength(5)
    expect(compactFlow(f)).toContain('- lvl game "Level 1" | press Esc → Pause; lose all health → Game Over')
    expect(() => applyFlowOps(f, [{ op: 'link', from: 'Title', to: 'Shop', action: 'x' }])).toThrow(/No screen "Shop"/)
    expect(() => applyFlowOps(f, [{ op: 'add_screen', name: 'pause' }])).toThrow(/already/)
  })
  it('lays screens out a row further from the start each, with ways back drawn apart', () => {
    const f = game()
    const l = layoutFlow(f)
    expect(l.at['title']!.y).toBeLessThan(l.at['lvl']!.y)
    expect(l.at['pause']!.y).toBe(l.at['over']!.y)
    expect(l.at['pause']!.x).not.toBe(l.at['over']!.x)
    const backs = f.links.filter((x) => l.back.has(x.id)).map((x) => x.action)
    expect(backs.sort()).toEqual(['Resume', 'Try again'])
  })
  it('says what a prototype still lacks from the flow, and nothing once it has it', () => {
    const f = game()
    const empty = { ...newPrototype('Slime run'), screens: [], start: '' }
    const built = applyProtoOps(empty, [
      { op: 'add_screen', name: 'Title', flow: 'title', elements: [{ kind: 'button', label: 'Play', link: 'Level 1' }] },
      { op: 'add_screen', name: 'Level 1', kind: 'game', flow: 'lvl', elements: [{ kind: 'player', label: 'Slime', link: 'Game Over' }, { kind: 'button', label: 'Pause', link: 'Pause' }] },
      { op: 'add_screen', name: 'Pause', flow: 'pause', elements: [{ kind: 'button', label: 'Resume', link: 'Level 1' }] }
    ])
    const g = protoGap(f, built)
    expect(g.add.map((s) => s.name)).toEqual(['Game Over'])
    expect(g.links.map((l) => l.link.action)).toEqual(['lose all health', 'Try again'])
    expect(gapText(g)).toContain('add the app screen "Game Over" (flow screen over)')
    const renamed = applyFlowOps(f, [{ op: 'update_screen', screen: 'Pause', name: 'Paused' }])
    expect(protoGap(renamed, built).rename).toEqual([{ screen: built.screens[2]!.id, from: 'Pause', to: 'Paused' }])
    const whole = applyProtoOps(built, [{ op: 'add_screen', name: 'Game Over', flow: 'over', elements: [{ kind: 'button', label: 'Try again', link: 'Title' }] }])
    expect(gapSize(protoGap(f, whole))).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'
import { applyProtoOps, compactPrototype, finishingPass, mockPrompt, newPrototype, normRot, protoSum, screenFacts, setUpReport, labelFont, gridOf } from './prototype'

/** The prototype's edits, as the AI and the panel make them. */

const draft = (): ReturnType<typeof newPrototype> =>
  applyProtoOps({ ...newPrototype('Slime run'), screens: [], start: '' }, [
    { op: 'settings', device: 'wide', palette: ['#102030', '#203040', '#ff8800', '#ffffff', '#888888'], style: 'cosy pixel art', start: 'Title' },
    { op: 'add_screen', name: 'Title', kind: 'game', elements: [{ kind: 'text', label: 'Slime Run', x: 20, y: 10, w: 60, h: 12 }, { kind: 'button', label: 'Play', x: 35, y: 60, w: 30, h: 12, role: 'cta', link: 'Level 1' }] },
    { op: 'add_screen', name: 'Level 1', kind: 'game', elements: [{ id: 'hero', kind: 'player', label: 'Slime', x: 10, y: 70, w: 8, h: 10 }, { kind: 'counter', label: 'Score', x: 80, y: 2, w: 18, h: 6, count: { from: 0, step: 10, every: 500 } }] }
  ])

describe('prototype edits', () => {
  it('drafts screens, settles the start and turns links by name into ids', () => {
    const p = draft()
    expect(p.screens.map((s) => s.name)).toEqual(['Title', 'Level 1'])
    expect(p.start).toBe(p.screens[0]!.id)
    const play = p.screens[0]!.elements[1]!
    expect(play.link).toBe(p.screens[1]!.id)
    expect(p.device).toBe('wide')
    expect(p.palette[2]).toBe('#ff8800')
  })
  it('keeps every number in the screen and every field checked', () => {
    const p = applyProtoOps(draft(), [{ op: 'add', screen: 'Title', elements: [{ kind: 'nonsense', label: 'x', x: -20, y: 250, w: 'wide', motion: 'teleport' }] }])
    const e = p.screens[0]!.elements[2]!
    expect([e.kind, e.x, e.y, e.w]).toEqual(['box', 0, 100, 30])
    expect(e.motion).toBeUndefined()
  })
  it('updates one element by id or label, leaving the original untouched for undo', () => {
    const before = draft()
    const after = applyProtoOps(before, [{ op: 'update', screen: 'Level 1', id: 'hero', x: 50, motion: 'float' }, { op: 'update', screen: 'Title', id: 'Play', label: 'Start' }])
    expect(after.screens[1]!.elements[0]).toMatchObject({ id: 'hero', x: 50, y: 70, motion: 'float' })
    expect(after.screens[0]!.elements[1]!.label).toBe('Start')
    expect(before.screens[1]!.elements[0]!.x).toBe(10)
  })
  it('removing a screen drops links to it and moves the start', () => {
    const p = applyProtoOps(draft(), [{ op: 'remove_screen', screen: 'Level 1' }])
    expect(p.screens[0]!.elements[1]!.link).toBeUndefined()
    expect(() => applyProtoOps(p, [{ op: 'remove_screen', screen: 'Title' }])).toThrow(/at least one/)
  })
  it('keeps a turn as whole degrees from −180 to 180, and none when upright', () => {
    const p = applyProtoOps(draft(), [{ op: 'update', screen: 'Level 1', id: 'hero', rot: 370.4 }])
    expect(p.screens[1]!.elements[0]!.rot).toBe(10)
    expect(compactPrototype(p)).toContain('turned 10°')
    const back = applyProtoOps(p, [{ op: 'update', screen: 'Level 1', id: 'hero', rot: -360 }])
    expect(back.screens[1]!.elements[0]!.rot).toBeUndefined()
    expect(normRot(-190)).toBe(170)
    expect(normRot(180)).toBe(180)
  })
  it('fingerprints what a prototype holds, not when it was saved', () => {
    const p = draft()
    expect(protoSum({ ...p, updatedAt: 1 })).toBe(protoSum({ ...p, updatedAt: 2 }))
    expect(protoSum(applyProtoOps(p, [{ op: 'update', screen: 'Title', id: 'Play', label: 'Go' }]))).not.toBe(protoSum(p))
  })
  it('says what is wrong instead of guessing', () => {
    expect(() => applyProtoOps(draft(), [{ op: 'add', screen: 'Shop', elements: [] }])).toThrow(/No screen "Shop"/)
  })
  it('reads back in a few lines, and describes a screen for the image model', () => {
    const p = draft()
    expect(compactPrototype(p)).toContain('button "Play" at 35,60 size 30×12 cta → Level 1')
    const prompt = mockPrompt(p, p.screens[1]!)
    expect(prompt).toMatch(/video game screen/)
    expect(prompt).toMatch(/the player character "Slime" at the bottom left/)
    expect(prompt).toMatch(/cosy pixel art/)
  })
})

describe('a screen in words', () => {
  it('says what is on it and what can happen there', () => {
    const p = applyProtoOps(newPrototype('Run'), [
      { op: 'add_screen', name: 'Game over', elements: [{ kind: 'button', label: 'Try again' }] },
      {
        op: 'add_screen',
        name: 'Level',
        kind: 'game',
        elements: [
          { kind: 'player', label: 'Mallow', link: 'Game over' },
          { kind: 'box', label: 'Coin', job: 'pickup' },
          { kind: 'box', label: 'Coin', job: 'pickup' },
          { kind: 'box', label: 'Thorn', job: 'hazard' },
          { kind: 'box', label: 'Flag', job: 'goal' },
          { kind: 'box', label: '' },
          { kind: 'bar', label: 'Health', drain: 'hit' }
        ]
      }
    ])
    const lvl = p.screens.find((s) => s.name === 'Level')!
    const facts = screenFacts(lvl, p.screens)
    expect(facts.items.map((x) => `${x.kind}:${x.label}×${x.n}`)).toEqual(['player:Mallow×1', 'box:Coin×2', 'box:Thorn×1', 'box:Flag×1', 'bar:Health×1'])
    expect(facts.can.map((x) => x.text)).toEqual(['Run and jump', 'Collect 2 coins', '1 thorn hurts', 'Reach the flag to win', 'Health drops when hurt', 'Losing goes to Game over'])
    expect(facts.can.map((x) => x.kind)).toEqual(['move', 'collect', 'hazard', 'goal', 'health', 'lose'])
    // symbols for labels are told in words
    const glyphs = applyProtoOps(p, [{ op: 'update', screen: lvl.id, id: lvl.elements[1]!.id, label: '●' }, { op: 'update', screen: lvl.id, id: lvl.elements[4]!.id, label: '⚑' }])
    const g = screenFacts(glyphs.screens.find((s) => s.name === 'Level')!, glyphs.screens)
    expect(g.can.map((x) => x.text)).toContain('Reach the goal to win')
    expect(g.items).toContainEqual({ kind: 'box', label: 'pickup', n: 1 })
  })
})

describe('the finishing pass', () => {
  const moments = ['pickup', 'jump', 'hurt', 'click', 'win', 'lose'] as const
  const base = (): ReturnType<typeof newPrototype> => {
    const p = newPrototype('Run')
    return applyProtoOps(p, [
      {
        op: 'add',
        screen: p.start,
        elements: [
          { kind: 'button', label: 'Play', x: 10, y: 10, w: 20, h: 8 },
          { kind: 'button', label: 'Shop', x: 10, y: 30, w: 20, h: 8, image: 'data:image/png;base64,AAAA' },
          { kind: 'box', label: '', role: 'card', x: 0, y: 0, w: 40, h: 40 },
          { kind: 'box', label: '●', job: 'pickup', x: 50, y: 50, w: 3, h: 5 },
          { kind: 'box', label: '', job: 'solid', x: 0, y: 90, w: 100, h: 10 },
          { kind: 'player', label: 'Mallow', x: 5, y: 80, w: 6, h: 9 },
          { kind: 'image', label: 'Logo', x: 40, y: 5, w: 20, h: 10 },
          { kind: 'text', label: 'Press the arrow keys to move left and right, then press space to jump over the gaps.', x: 5, y: 60, w: 90, h: 6 },
          { kind: 'text', label: 'Moss & Mallow', x: 5, y: 2, w: 90, h: 6 }
        ]
      }
    ])
  }
  it('lists what is still drawn in code, empty pictures and help-text words, by kind', () => {
    const g = Object.fromEntries(finishingPass(base(), [...moments]).map((x) => [x.id, x]))
    expect(g['buttons']!.items.map((i) => i.label)).toEqual(['Play'])
    expect(g['panels']!.items).toHaveLength(1)
    expect(g['pieces']!.items.map((i) => i.label)).toEqual(['●', 'Box', 'Mallow'])
    expect(g['pictures']!.items.map((i) => i.label)).toEqual(['Logo'])
    expect(g['words']!.items).toHaveLength(1)
    expect(g['sounds']!.left).toBe(6)
  })
  it('drops what is done: sounds of its own, and screens shown as a painted mockup', () => {
    let p = applyProtoOps(base(), [{ op: 'settings', sounds: { pickup: 'a1', jump: 'a2', hurt: 'a3', click: 'a4', win: 'a5', lose: 'a6' } }])
    expect(finishingPass(p, [...moments]).some((g) => g.id === 'sounds')).toBe(false)
    p = { ...p, screens: p.screens.map((s) => ({ ...s, mock: { image: 'data:image/png;base64,AAAA', at: 1 } })) }
    expect(finishingPass(p, [...moments])).toEqual([])
  })
  it('keeps, and takes back, a sound for a moment', () => {
    const p = applyProtoOps(base(), [{ op: 'settings', sounds: { pickup: 'a1', jump: 'a2' } }])
    expect(p.sounds).toEqual({ pickup: 'a1', jump: 'a2' })
    expect(applyProtoOps(p, [{ op: 'settings', sounds: { pickup: null, nope: 'x' } as never }]).sounds).toEqual({ jump: 'a2' })
  })
})

describe('what Set up did', () => {
  it('says each piece it changed, in words, and counts the rest', () => {
    const p = draft()
    const level = p.screens.find((s) => s.name === 'Level 1')!
    const hero = level.elements.find((e) => e.id === 'hero')!
    const score = level.elements.find((e) => e.kind === 'counter')!
    const title = p.screens.find((s) => s.name === 'Title')!
    const after = applyProtoOps(p, [
      { op: 'update', screen: level.id, id: hero.id, controls: 'topdown', link: 'Title' },
      { op: 'update', screen: level.id, id: score.id, count: { from: 0, step: 1, every: 0, on: 'pickup' } }
    ])
    const r = setUpReport(p, after, [{ screen: level.id, id: hero.id }, { screen: level.id, id: score.id }, { screen: title.id, id: title.elements[0]!.id }])
    expect(r.done).toEqual(['Slime: goes to Title, walks, seen from above', 'Score: counts pickups'])
    expect(r.unchanged).toBe(1)
  })
})

describe('a label fits its box', () => {
  it('is sized by its height when it fits across', () => {
    expect(labelFont({ kind: 'button', label: 'Play', w: 30, h: 10 })).toBe('min(3.8cqh, 7.83cqh, 8.91cqw)')
  })
  it('never needs more width than its box, wrapping a long label in a small square', () => {
    const f = labelFont({ kind: 'box', label: 'a cat bed', w: 8, h: 8 })
    expect(f).toContain('max(')
    expect(f).toContain('cqw')
  })
})

describe('a label written as rows', () => {
  const board = '🐈 × · ·\n× × · ·\n· · · 🐈\n· · × ×'
  it('is a grid when every row has the same number of cells', () => {
    expect(gridOf(board)).toEqual([['🐈', '×', '·', '·'], ['×', '×', '·', '·'], ['·', '·', '·', '🐈'], ['·', '·', '×', '×']])
    expect(labelFont({ kind: 'box', label: board, w: 80, h: 32 })).toBe('min(4.8cqh, 12cqw)')
  })
  it('is plain lines when the rows differ or there is one row', () => {
    expect(gridOf('☀  🪟  🐈\nAfternoon at the Window')).toBeNull()
    expect(gridOf('Play now')).toBeNull()
    expect(labelFont({ kind: 'box', label: 'Nap\nlonger line', w: 80, h: 30 })).toBe('min(4.6cqh, 11.74cqh, 10.27cqw)')
  })
})

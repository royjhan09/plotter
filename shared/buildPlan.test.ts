import { describe, expect, it } from 'vitest'
import { BUILD_CAP, buildBrief, coderExtras, parseBlocked, parseBuildPlan, stepBrief, withoutBuildMarkers } from './buildPlan'
import { proofOf } from './workflow'
import type { Flow } from './flow'
import type { Prototype } from './prototype'

const flow: Flow = {
  id: 'f1',
  title: 'Pocket Catnap',
  start: 'title',
  screens: [
    { id: 'title', name: 'Title', kind: 'app', note: 'Logo, Play, Help' },
    { id: 'load', name: 'Load the room', kind: 'step', note: 'Picks today’s room' },
    { id: 'room', name: 'Room', kind: 'game', note: 'Slide the cat to its bed' }
  ],
  links: [
    { id: 'l1', from: 'title', to: 'load', action: 'click Play' },
    { id: 'l2', from: 'load', to: 'room', action: '' }
  ],
  createdAt: 0,
  updatedAt: 0
}

const proto: Prototype = {
  id: 'p1',
  title: 'Pocket Catnap',
  device: 'phone',
  palette: ['#fff8f0', '#ffffff', '#e8590c', '#222222', '#888888'],
  style: 'cosy, soft pastels',
  start: 's1',
  screens: [
    { id: 's1', name: 'Title', kind: 'app', elements: [{ id: 'e1', kind: 'button', label: 'Play', x: 10, y: 70, w: 80, h: 10, link: 's2' }] },
    {
      id: 's2',
      name: 'Room',
      kind: 'game',
      elements: [
        { id: 'e2', kind: 'player', label: 'Cat', x: 10, y: 10, w: 10, h: 10, controls: 'topdown', link: 's1' },
        { id: 'e3', kind: 'box', label: 'Bed', x: 80, y: 80, w: 10, h: 10, job: 'goal', note: 'the cat sleeps here' }
      ]
    }
  ],
  createdAt: 0,
  updatedAt: 0
}

describe('build plan', () => {
  it('reads the plan Claude Code proposed, step by step, with what done looks like and its proof', () => {
    const plan = parseBuildPlan(`Here is how I would build it.
<build_plan title="Pocket Catnap">
1. Run an empty Godot project | Done when: it opens to a blank window | Proof: picture
2. Title screen with Play | Done when: Play goes to the room | Proof: Tests
- Sliding cat | Done when: arrows move the cat a tile at a time
</build_plan>
Shall I start?`)
    expect(plan?.title).toBe('Pocket Catnap')
    expect(plan?.steps).toEqual([
      { step: 'Run an empty Godot project', doneWhen: 'it opens to a blank window', proof: 'picture' },
      { step: 'Title screen with Play', doneWhen: 'Play goes to the room', proof: 'tests' },
      { step: 'Sliding cat', doneWhen: 'arrows move the cat a tile at a time', proof: 'tests' }
    ])
  })

  it('has no plan without steps, and leaves the markers out of what the chat shows', () => {
    expect(parseBuildPlan('<build_plan title="x">\n\n</build_plan>')).toBeNull()
    expect(parseBuildPlan('Just a reply.')).toBeNull()
    expect(withoutBuildMarkers('Plan below.\n<build_plan>\nA | Done when: b\n</build_plan>')).toBe('Plan below.')
    expect(withoutBuildMarkers('Tried twice. <step_blocked>Godot is not installed</step_blocked>')).toBe('Tried twice.')
  })

  it('reads why a step is blocked', () => {
    expect(parseBlocked('It fails.\n<step_blocked>The export templates are missing; install them</step_blocked>')).toEqual({ why: 'The export templates are missing; install them', onYou: false })
    expect(parseBlocked('All good.')).toBeUndefined()
  })

  it('reads a step only the user can unblock', () => {
    expect(parseBlocked('Asked for them.\n<step_blocked for="you">The Android SDK and Java 17 are not installed</step_blocked>')).toEqual({ why: 'The Android SDK and Java 17 are not installed', onYou: true })
    expect(withoutBuildMarkers('Asked for them. <step_blocked for="you">No SDK</step_blocked>')).toBe('Asked for them.')
  })

  it('briefs one step, with what the last check found missing', () => {
    const first = stepBrief({ label: 'Title screen', n: 2, of: 5, doneWhen: 'Play goes to the room' })
    expect(first).toContain('Build step 2 of 5: "Title screen".')
    expect(first).toContain('Done when: Play goes to the room.')
    expect(first).not.toContain('not done yet')
    const again = stepBrief({ label: 'Title screen', n: 2, of: 5, why: 'Play does nothing', missing: ['a working Play button'] })
    expect(again).toContain('not done yet: Play does nothing. Missing: a working Play button.')
    // a verdict that ends its own sentence gets no second full stop
    const ended = stepBrief({ label: 'Board', n: 1, of: 3, doneWhen: 'it draws.', why: 'No screenshot.', missing: ['a screenshot of the board.'] })
    expect(ended).toContain('Done when: it draws. The last check said it is not done yet: No screenshot. Missing: a screenshot of the board. Fix that.')
  })

  it('tells the coding AI the map, each screen with what its pieces do, and where the mockups are', () => {
    const brief = buildBrief(flow, proto, { s2: 'C:\\refs\\p1-s2-abc.png' }, 'C:\\samples\\c1.html')
    expect(brief).toContain('The map "Pocket Catnap" (it starts at Title):')
    expect(brief).toContain('- Load the room (step, no screen): Picks today’s room')
    expect(brief).toContain('  → Load the room: click Play')
    expect(brief).toContain('## Title (start)')
    expect(brief).toContain('- button "Play" → Room')
    expect(brief).toContain('- player (topdown) "Cat" → on losing, Title')
    expect(brief).toContain('- box, goal "Bed": the cat sleeps here')
    expect(brief).toContain('## Room, mockup: C:\\refs\\p1-s2-abc.png')
    expect(brief).toContain('never copy that look')
    expect(brief).toContain('C:\\samples\\c1.html')
  })

  it('keeps what it tells under its cap, saying what was cut', () => {
    const big: Flow = { ...flow, screens: Array.from({ length: 600 }, (_, i) => ({ id: `s${i}`, name: `Screen number ${i}`, kind: 'app' as const, note: 'A screen with a few things on it' })), links: [] }
    const brief = buildBrief(big, null)
    expect(brief.length).toBeLessThanOrEqual(BUILD_CAP + 40)
    expect(brief).toMatch(/… \(cut: \d+ more lines\)$/)
  })

  it('shows the other AIs the plan and a blocked step beside the words', () => {
    expect(coderExtras({ toolRuns: [{ kind: 'plan', title: 'Build plan: Catnap', plan: { steps: ['Run it', 'Title'] } }] })).toBe('\n(Build plan: Catnap: 1. Run it; 2. Title)')
    expect(coderExtras({ blocked: 'no Godot' })).toBe('\n(Blocked: no Godot)')
  })
})

describe('proof from Claude Code in a Plotter chat', () => {
  it('reads what its answer kept of its run', () => {
    const proof = proofOf([
      {
        role: 'assistant',
        speaker: 'claude',
        ranProof: [
          { kind: 'tool', text: 'npm test', result: { ok: true, out: '12 passed' } },
          { kind: 'tool', text: 'Edit src/title.ts' },
          { kind: 'image', text: 'data:image/jpeg;base64,AAAA' }
        ]
      }
    ])
    expect(proof.lines).toEqual(['Claude Code ran npm test: passed, output: 12 passed', 'Claude Code changed src/title.ts.'])
    expect(proof.pictures).toEqual(['data:image/jpeg;base64,AAAA'])
  })
})

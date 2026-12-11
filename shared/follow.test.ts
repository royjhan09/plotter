import { describe, expect, it } from 'vitest'
import { applyEdit, checkBrief, CODER, coderChecked, followNote, judgeRun, lastCheck, lessonLine, moveRun, newRun, noteRun, offerRun, offerStateRun, offMapRun, proofKindOf, proofOf, retryRun, ruleFor, runStepId, yourWordRun, YOU, type Workflow, type WorkflowCopy } from './workflow'
import { checkSpan } from './workflowRun'

const copy = (): WorkflowCopy => ({
  id: 'c1',
  name: 'Yours',
  nodes: [
    { id: 's1', label: 'Idea', kind: 'start' },
    { id: 's2', label: 'Test asset', kind: 'step', roles: ['r1'], tips: [{ text: 'PixelLab for a quick sprite', when: 'the art only needs to read', source: { title: 'Dev Log 13', url: 'https://example.com/v', at: 10 } }] },
    { id: 's3', label: 'Art final?', kind: 'decision', roles: [YOU] },
    { id: 's4', label: 'Polish in Aseprite', kind: 'manual', roles: [YOU] },
    { id: 's5', label: 'Ship', kind: 'end' }
  ],
  edges: [
    { id: 'e1', from: 's1', to: 's2' },
    { id: 'e2', from: 's2', to: 's3' },
    { id: 'e3', from: 's3', to: 's4', label: 'final', tradeoff: 'an hour of hand work' },
    { id: 'e4', from: 's3', to: 's5', label: 'just testing', tradeoff: 'rough look' },
    { id: 'e5', from: 's4', to: 's5' }
  ]
})
const wf = (): Workflow => ({ id: 'w', title: 'Make a sprite', goal: 'a playable test', copies: [copy()], log: [], version: 0, seq: 5, createdAt: 0, updatedAt: 0 })

describe('following a workflow', () => {
  it('starts on the first step after Start', () => {
    const r = newRun('r1', copy(), 1)
    expect(r.at).toBe('s2')
    expect(r.steps['s2']?.state).toBe('doing')
  })
  it('moves by the only way, waits at a decision until a way is picked, and finishes at End', () => {
    const c = copy()
    let r = moveRun(newRun('r1', c, 1), c, { state: 'done', now: 2 })
    expect(r.at).toBe('s3')
    expect(r.steps['s2']).toMatchObject({ state: 'done', doneAt: 2 })
    const stuck = moveRun(r, c, { state: 'done', now: 3 })
    expect(stuck.at).toBe('s3')
    r = moveRun(r, c, { state: 'done', way: 'e4', now: 3 })
    expect(r.at).toBeNull()
    expect(r.endedAt).toBe(3)
    expect(r.steps['s3']?.way).toBe('e4')
  })
  it('goes anywhere when told, without marking the step it leaves', () => {
    const c = copy()
    const r = moveRun(newRun('r1', c, 1), c, { to: 's4', now: 2 })
    expect(r.at).toBe('s4')
    expect(r.steps['s2']?.state).toBe('doing')
  })
  it('keeps notes and off-the-map work, capped', () => {
    let r = newRun('r1', copy(), 1)
    for (let i = 0; i < 40; i++) r = noteRun(r, 's2', `n${i}`, 'you', i)
    expect(r.steps['s2']?.notes).toHaveLength(30)
    r = offMapRun(r, 'Asked a friend', 5)
    expect(r.offMap[0]).toMatchObject({ text: 'Asked a friend', after: 's2' })
  })
  it('tells the reply only where it is and what comes next, in a small note', () => {
    const w = wf()
    const c = w.copies[0]!
    let r = moveRun(newRun('r1', c, 1), c, { state: 'done', now: 2 })
    const note = followNote(w, r, (id) => (id === 'r1' ? 'Artist' : id))
    expect(note).toContain('Now: "Art final?" (a decision)')
    expect(note).toContain('Done so far: Test asset')
    expect(note).toContain('final → "Polish in Aseprite" (gives up: an hour of hand work)')
    expect(note).toContain('the user, by hand')
    expect(note.length).toBeLessThan(1500)
    r = newRun('r2', c, 1)
    const first = followNote(w, r, () => 'Artist')
    expect(first).toContain('Done by: Artist')
    expect(first).toContain('Tip: PixelLab for a quick sprite (when the art only needs to read) [from Dev Log 13]')
    expect(first).toContain('Next: "Art final?"')
  })
  it('sets and clears a way’s trade-off', () => {
    const w = wf()
    applyEdit(w, { op: 'edge', copyId: 'c1', edgeId: 'e1', patch: { tradeoff: 'slower' } })
    expect(w.copies[0]!.edges[0]!.tradeoff).toBe('slower')
    applyEdit(w, { op: 'edge', copyId: 'c1', edgeId: 'e1', patch: { tradeoff: '' } })
    expect(w.copies[0]!.edges[0]!.tradeoff).toBeUndefined()
  })

  it('an Overseer verdict moves the run on only when done, and keeps what is missing', () => {
    const c = copy()
    const r0 = { ...newRun('r1', c, 1), ask: { at: 2, by: 'r1', text: 'Drew it' } }
    const held = judgeRun(r0, c, { verdict: 'not_yet', why: 'No sprite shown', missing: ['Show the sprite', ' '] }, 3, () => '9')
    expect(held.at).toBe('s2')
    expect(held.ask).toBeUndefined()
    expect(lastCheck(held)).toMatchObject({ verdict: 'not_yet', missing: ['Show the sprite'] })
    const on = judgeRun(held, c, { verdict: 'done', why: 'Shown and reads well', beforeNext: ['Decide the size'] }, 4, () => '9')
    expect(on.at).toBe('s3')
    expect(on.steps['s2']?.checks).toHaveLength(2)
    // at a decision with no way given, it waits for the user's pick (the step is done, the run stays)
    const wait = judgeRun(on, c, { verdict: 'done', why: 'Fine' }, 5, () => '9')
    expect(wait.at).toBe('s3')
    expect(wait.steps['s3']?.state).toBe('done')
    expect(judgeRun(on, c, { verdict: 'done', why: 'Fine', way: 'e3' }, 5, () => '9').at).toBe('s4')
  })
  it('a fix step becomes current for this run only, and done goes back to the step it came from', () => {
    const c = copy()
    const r = judgeRun(newRun('r1', c, 1), c, { verdict: 'change', why: 'The palette is missing', detour: { label: 'Pick a palette', roles: [YOU], doneWhen: 'four colours chosen' } }, 2, () => '7')
    expect(r.at).toBe('d7')
    expect(r.detours?.[0]).toMatchObject({ label: 'Pick a palette', from: 's2', doneWhen: 'four colours chosen' })
    expect(runStepId(r)).toBe('s2')
    expect(c.nodes.find((n) => n.id === 'd7')).toBeUndefined()
    const back = judgeRun(r, c, { verdict: 'done', why: 'Chosen' }, 3, () => '8')
    expect(back.at).toBe('s2')
    expect(back.steps['d7']?.state).toBe('done')
    expect(back.steps['s2']?.state).toBe('doing')
    // change by skipping ahead
    const skip = judgeRun(newRun('r1', c, 1), c, { verdict: 'change', why: 'Art is already final', to: 's4' }, 2, () => '9')
    expect(skip.at).toBe('s4')
    expect(skip.steps['s2']?.state).toBe('skipped')
  })
  it('offers to change the workflow are kept once each, and taken or dropped by the user', () => {
    let r = newRun('r1', copy(), 1)
    r = offerRun(r, { text: 'Add a palette step', kind: 'step' }, 'o1')
    r = offerRun(r, { text: 'add a palette step', kind: 'step' }, 'o2')
    expect(r.offers).toHaveLength(1)
    r = offerStateRun(r, 'o1', 'taken')
    expect(r.offers?.[0]?.state).toBe('taken')
  })
  it('briefs the Overseer with the step, what done looks like, way ids and steps it can skip to', () => {
    const w = wf()
    const c = w.copies[0]!
    c.nodes[1]!.doneWhen = 'a sprite shown that reads at 32px'
    let r = noteRun(newRun('r1', c, 1), 's2', 'Used PixelLab', 'r1', 2)
    r = judgeRun(r, c, { verdict: 'not_yet', why: 'Too blurry' }, 3, () => '9')
    const brief = checkBrief(w, r, (id) => (id === 'r1' ? 'Artist' : id))
    expect(brief).toContain('Done when: a sprite shown that reads at 32px.')
    expect(brief).toContain('Note (Artist): Used PixelLab')
    expect(brief).toContain('Your earlier check: not yet: Too blurry')
    expect(brief).toContain('s4 "Polish in Aseprite"')
    expect(brief.length).toBeLessThan(1200)
    const at3 = moveRun(r, c, { state: 'done', now: 4 })
    expect(checkBrief(w, at3, (id) => id)).toContain('e3 final → "Polish in Aseprite"')
  })

  it('resolves a step’s rule: the default for its proof, your rules over it, the step’s own over those', () => {
    const c = copy()
    expect(proofKindOf(c.nodes[1]!)).toBe('text')
    expect(proofKindOf(c.nodes[2]!)).toBe('decision')
    expect(proofKindOf(c.nodes[3]!)).toBe('user')
    expect(ruleFor({ proof: 'motion' })).toMatchObject({ signOff: 'after', tries: 2, strict: 'strict' })
    expect(ruleFor({ proof: 'tests' }, { tests: { tries: 5 } })).toMatchObject({ signOff: 'none', tries: 5 })
    expect(ruleFor({ proof: 'picture', rule: { signOff: 'after' } }, { picture: { signOff: 'none', strict: 'light' } })).toMatchObject({ signOff: 'after', strict: 'light' })
  })
  it('records as proof only what Plotter saw happen: runs, Claude Code’s commands, pictures and files, capped', () => {
    const png = 'data:image/png;base64,AAAA'
    const p = proofOf([
      { role: 'assistant', speaker: 'Coder', text: 'All tests pass!' } as never,
      { role: 'assistant', speaker: 'Coder', toolRuns: [{ kind: 'python', title: 'Ran Python', code: '# check\nprint(add(2, 2))', output: '4' }] },
      { role: 'assistant', speaker: 'Coder', cc: { steps: [{ kind: 'tool', text: 'Run npm test', result: { ok: false, out: '1 failed' } }, { kind: 'tool', text: 'Edit src/a.ts' }] } },
      { role: 'assistant', speaker: 'Artist', toolRuns: [{ kind: 'image', title: 'Made a picture', code: 'a fox', figures: [png] }] },
      { role: 'user', attachments: [{ kind: 'image', name: 'shot.png', data: png }, { kind: 'pdf', name: 'brief.pdf', data: 'data:application/pdf;base64,' }] }
    ])
    expect(p.lines.join('\n')).not.toContain('All tests pass')
    expect(p.lines[0]).toContain('ran Python (print(add(2, 2))): output: 4')
    expect(p.lines[1]).toContain('ran Run npm test: failed, output: 1 failed')
    expect(p.lines[2]).toContain('changed src/a.ts')
    expect(p.lines.some((l) => l.includes('the file brief.pdf'))).toBe(true)
    expect(p.pictures).toHaveLength(2)
    const many = proofOf(Array.from({ length: 20 }, (_, i) => ({ role: 'assistant', toolRuns: [{ kind: 'image', title: 'x', figures: [`data:image/png;base64,${i}`] }] })))
    expect(many.lines).toHaveLength(12)
    expect(many.pictures).toHaveLength(4)
    expect(many.pictures.at(-1)).toContain(',19')
  })
  it('a pass that needs your word waits for you; a not yet counts a try and is stuck past its tries', () => {
    const c = copy()
    c.nodes[1]!.rule = { signOff: 'after', tries: 1 }
    let r = newRun('r1', c, 1)
    r = judgeRun(r, c, { verdict: 'done', why: 'Sprite reads well.' }, 2, () => '9')
    expect(r.at).toBe('s2')
    expect(r.steps['s2']?.wait).toBe('you')
    r = yourWordRun(r, c, false, 'The outline is too thin.', 3)
    expect(r.steps['s2']).toMatchObject({ tries: 1 })
    expect(r.steps['s2']?.wait).toBeUndefined()
    expect(lastCheck(r)).toMatchObject({ verdict: 'not_yet', by: 'you', why: 'The outline is too thin.' })
    r = judgeRun(r, c, { verdict: 'not_yet', why: 'Still thin.', progress: true }, 4, () => '9')
    expect(r.steps['s2']?.tries).toBe(1)
    r = judgeRun(r, c, { verdict: 'not_yet', why: 'Still thin.' }, 5, () => '9')
    expect(r.steps['s2']).toMatchObject({ tries: 2, wait: 'stuck' })
    r = retryRun(r)
    expect(r.steps['s2']?.tries).toBeUndefined()
    expect(r.steps['s2']?.wait).toBeUndefined()
    r = yourWordRun(r, c, true, undefined, 6)
    expect(r.at).toBe('s3')
    expect(r.steps['s2']?.wait).toBeUndefined()
  })
  it('a worker that cannot finish a step uses up a try and is stuck past its tries', () => {
    const c = copy()
    c.nodes[1]!.rule = { tries: 1 }
    let r = newRun('r1', c, 1)
    r = judgeRun(r, c, { verdict: 'not_yet', blocked: true, why: 'No module named flashstreak.', missing: ['the flashstreak package'] }, 2, () => '9')
    expect(lastCheck(r)).toMatchObject({ verdict: 'not_yet', blocked: true })
    expect(r.steps['s2']).toMatchObject({ tries: 1 })
    expect(r.steps['s2']?.wait).toBeUndefined()
    r = judgeRun(r, c, { verdict: 'not_yet', blocked: true, why: 'Still no flashstreak.' }, 3, () => '9')
    expect(r.steps['s2']).toMatchObject({ tries: 2, wait: 'stuck' })
  })
  it('a step blocked on what only you can do waits for you at once, never sent back', () => {
    const c = copy()
    let r = newRun('r1', c, 1)
    r = judgeRun(r, c, { verdict: 'not_yet', blocked: true, onYou: true, why: 'The Android SDK, Java 17 and the export templates are not installed.' }, 2, () => '9')
    expect(lastCheck(r)).toMatchObject({ verdict: 'not_yet', blocked: true, onYou: true })
    expect(r.steps['s2']).toMatchObject({ tries: 1, wait: 'stuck' })
    // on you without being blocked is nothing: only the one doing it says what it waits on
    r = judgeRun(newRun('r2', c, 1), c, { verdict: 'not_yet', onYou: true, why: 'Missing a test.' }, 2, () => '9')
    expect(r.steps['s2']?.wait).toBeUndefined()
  })
  it('a step blocked twice in a row waits for you, with tries left', () => {
    const c = copy()
    let r = newRun('r1', c, 1)
    r = judgeRun(r, c, { verdict: 'not_yet', blocked: true, why: 'Java 17 is missing.' }, 2, () => '9')
    expect(r.steps['s2']?.wait).toBeUndefined()
    r = judgeRun(r, c, { verdict: 'not_yet', blocked: true, why: 'Java 17 is still missing.' }, 3, () => '9')
    expect(r.steps['s2']).toMatchObject({ tries: 2, wait: 'stuck' })
    // a block after a not yet of the Overseer's is its first: it goes back
    r = judgeRun(newRun('r2', c, 1), c, { verdict: 'not_yet', why: 'Tapping Play does nothing.' }, 2, () => '9')
    r = judgeRun(r, c, { verdict: 'not_yet', blocked: true, why: 'Java 17 is missing.' }, 3, () => '9')
    expect(r.steps['s2']?.wait).toBeUndefined()
  })
  it('a step Claude Code built is played: its proof is Played, its pictures stay on its latest check only', () => {
    const c = copy()
    c.nodes[1] = { ...c.nodes[1]!, roles: [CODER], proof: 'play', doneWhen: 'tap Play, the room opens' }
    let r = newRun('r1', c, 1)
    expect(coderChecked(r, c)).toBe(true)
    expect(coderChecked(newRun('r2', copy(), 1), copy())).toBe(false)
    expect(ruleFor(c.nodes[1]!)).toEqual({ signOff: 'after', tries: 3, strict: 'normal' })
    r = judgeRun(r, c, { verdict: 'not_yet', why: 'Tapping Play does nothing.', seen: ['data:a', 'data:b'], shots: ['C:/c/1.jpg', 'C:/c/2.jpg'] }, 2, () => '9')
    expect(lastCheck(r)).toMatchObject({ seen: ['data:a', 'data:b'], shots: ['C:/c/1.jpg', 'C:/c/2.jpg'] })
    r = judgeRun(r, c, { verdict: 'not_yet', why: 'The room opens, but the cat is missing.', seen: ['data:c'] }, 3, () => '9')
    const checks = r.steps['s2']!.checks!
    expect(checks[0]!.seen).toBeUndefined()
    expect(checks[0]!.shots).toEqual(['C:/c/1.jpg', 'C:/c/2.jpg'])
    expect(checks[1]!.seen).toEqual(['data:c'])
  })

  it('a check reads the latest report and brief, shortened, with everything the user wrote and none of its own replies', () => {
    const long = `Built it. ${'The marsh ripples and the reeds sway at both edges. '.repeat(60)}`
    const span = [
      { role: 'user', text: 'Build step 6 of 6.', step: { n: 6 } },
      { role: 'assistant', speaker: 'claude', text: 'First try.', cc: { steps: [] } },
      { role: 'assistant', speaker: 'ov', text: 'Not yet: no ripples.' },
      { role: 'user', text: 'Make the reeds greener.' },
      { role: 'user', text: 'Build step 6 of 6. The Overseer says not yet.', step: { n: 6 } },
      { role: 'assistant', speaker: 'claude', text: long, cc: { steps: [{ kind: 'tool', text: 'Edit scenes/marsh.gd' }] } },
      { role: 'assistant', speaker: 'plotter', text: 'It is being checked.' }
    ]
    const read = checkSpan(span, 'ov')
    expect(read.map((m) => m.text.slice(0, 24))).toEqual(['Make the reeds greener.', 'Build step 6 of 6. The O', 'Built it. The marsh ripp', 'It is being checked.'])
    const report = read[2]!
    expect(report.text.length).toBeLessThanOrEqual(2000 + 14)
    expect(report.text).toMatch(/\w\.?… \(shortened\)$/)
    expect(report.cc).toBeUndefined()
    expect(checkSpan([{ role: 'assistant', speaker: 'claude', text: 'Short.' }], 'ov')[0]!.text).toBe('Short.')
  })

  it('a pass keeps what the Overseer could not confirm, for you to look at, and tells its next check', () => {
    const w = wf()
    const c = w.copies[0]!
    c.nodes[1] = { ...c.nodes[1]!, roles: [CODER], proof: 'play' }
    const r = judgeRun(newRun('r1', c, 1), c, { verdict: 'done', why: 'Ripples and gusts move.', unconfirmed: ['the hit pose held between flash and release', ' '] }, 2, () => '9')
    expect(r.steps['s2']).toMatchObject({ wait: 'you', checks: [{ verdict: 'done', unconfirmed: ['the hit pose held between flash and release'] }] })
    expect(checkBrief(w, r, (id) => id)).toContain('Could not confirm: the hit pose held between flash and release.')
  })
  it('a not yet on a step you work by hand counts no tries', () => {
    const c = copy()
    let r = moveRun(moveRun(newRun('r1', c, 1), c, { state: 'done', now: 2 }), c, { state: 'done', way: 'e3', now: 3 })
    expect(r.at).toBe('s4')
    r = judgeRun(r, c, { verdict: 'not_yet', why: 'Not polished.' }, 4, () => '9')
    expect(r.steps['s4']?.tries).toBeUndefined()
  })
  it('tells the Overseer what proof the step needs, how strict to be, and what was recorded', () => {
    const w = wf()
    const r = newRun('r1', w.copies[0]!, 1)
    const b = checkBrief(w, r, () => 'Artist', { lines: ['Artist made a picture (attached below).'], pictures: [] }, { text: { strict: 'light' } })
    expect(b).toContain('Proof needed: the text itself')
    expect(b).toContain('Strictness: light')
    expect(b).toContain('- Artist made a picture')
    expect(checkBrief(w, r, () => 'Artist', { lines: [], pictures: [] })).toContain('nothing was recorded')
  })
})

describe('a lesson found testing', () => {
  it('becomes a guideline line, only with a known skill and some text', () => {
    expect(lessonLine({ skill: 'design-ui', text: ' Text on a phone is at least 16 px. ', area: 'Type' })).toEqual({ kind: 'line', skill: 'design-ui', text: 'Text on a phone is at least 16 px.', area: 'Type' })
    expect(lessonLine({ skill: 'design-ux', text: 'A save says it saved.' })).toEqual({ kind: 'line', skill: 'design-ux', text: 'A save says it saved.' })
    expect(lessonLine({ skill: 'tone', text: 'Be nice.' })).toBeUndefined()
    expect(lessonLine({ skill: 'design-ui', text: '  ' })).toBeUndefined()
    expect(lessonLine('design-ui')).toBeUndefined()
    expect(lessonLine(undefined)).toBeUndefined()
  })
})

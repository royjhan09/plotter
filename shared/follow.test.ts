import { describe, expect, it } from 'vitest'
import { applyEdit, followNote, moveRun, newRun, noteRun, offMapRun, YOU, type Workflow, type WorkflowCopy } from './workflow'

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
})

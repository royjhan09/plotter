import { describe, expect, it } from 'vitest'
import { applyEdit, branchOf, checkBrief, compactWorkflow, crossEdits, crossRun, crossedOut, firstStep, followNote, forkOf, liveCopy, moveRun, newRun, type Crossed, type Workflow, type WorkflowCopy } from './workflow'

// Idea → Art style? → (bought) Buy a pack → Import → Ship
//                   → (made)   Draw sprites → Import
const copy = (): WorkflowCopy => ({
  id: 'c1',
  name: 'Yours',
  nodes: [
    { id: 's1', label: 'Idea', kind: 'start' },
    { id: 's2', label: 'Art style?', kind: 'decision' },
    { id: 's3', label: 'Buy a pack', kind: 'step' },
    { id: 's4', label: 'Draw sprites', kind: 'step' },
    { id: 's5', label: 'Import', kind: 'step' },
    { id: 's6', label: 'Test it', kind: 'step' },
    { id: 's7', label: 'Ship', kind: 'end' }
  ],
  edges: [
    { id: 'e1', from: 's1', to: 's2' },
    { id: 'e2', from: 's2', to: 's3', label: 'bought' },
    { id: 'e3', from: 's2', to: 's4', label: 'made' },
    { id: 'e4', from: 's3', to: 's5' },
    { id: 'e5', from: 's4', to: 's5' },
    { id: 'e6', from: 's5', to: 's6' },
    { id: 'e7', from: 's6', to: 's7' },
    { id: 'e8', from: 's6', to: 's5', loop: true }
  ]
})
const crossed: Crossed = { why: 'No image key', unless: 'an image key', at: 5, runId: 'r1' }
const ids = (): ((p: 's' | 'e') => string) => {
  let n = 20
  return (p) => `${p}${++n}`
}
const play = (c: WorkflowCopy, edits: ReturnType<typeof crossEdits>): WorkflowCopy => {
  const wf: Workflow = { id: 'w', title: 't', goal: '', copies: [c], log: [], version: 0, seq: 30, createdAt: 0, updatedAt: 0 }
  for (const e of edits!.edits) applyEdit(wf, e)
  return wf.copies[0]!
}

describe('a workflow as a tree', () => {
  it('finds the fork a step hangs from, and none for a step the ways join at', () => {
    expect(forkOf(copy(), 's4')).toMatchObject({ fork: { id: 's2' }, edge: { id: 'e3' } })
    expect(forkOf(copy(), 's5')?.fork.id).toBe('s2')
    expect(forkOf(copy(), 's2')).toBeUndefined()
  })
  it('a way’s branch is only the steps reached through it alone', () => {
    expect([...branchOf(copy(), 'e3')]).toEqual(['s4'])
    expect([...branchOf(copy(), 'e6')].sort()).toEqual(['s6', 's7'])
  })
  it('crossing out a way under a fork hides it and its branch, and nothing else', () => {
    const c = play(copy(), crossEdits(copy(), 's4', crossed, ids()))
    expect(c.edges.find((e) => e.id === 'e3')?.crossed).toMatchObject({ why: 'No image key', unless: 'an image key' })
    const live = liveCopy(c)
    expect(live.nodes.map((n) => n.id)).not.toContain('s4')
    expect(live.edges.map((e) => e.id)).not.toContain('e3')
    expect(live.edges.map((e) => e.id)).not.toContain('e5')
    expect(live.nodes.map((n) => n.id)).toContain('s5')
    expect(crossedOut(c, 's2').map((x) => x.to?.label)).toEqual(['Draw sprites'])
    // nothing crossed: the same copy
    const plain = copy()
    expect(liveCopy(plain)).toBe(plain)
    // every way to the goal crossed out: the goal stays
    const both = play(c, crossEdits(c, 's3', crossed, ids()))
    expect(liveCopy(both).nodes.map((n) => n.id)).toEqual(['s1', 's2', 's7'])
  })
  it('a step on a straight line (or where ways join) gets a fork of its own, its old way crossed out', () => {
    const r = crossEdits(copy(), 's6', crossed, ids())!
    expect(r.made).toBe(true)
    const c = play(copy(), r)
    const fork = c.nodes.find((n) => n.id === r.forkId)!
    expect(fork).toMatchObject({ kind: 'decision', label: 'How to test it' })
    expect(c.edges.filter((e) => e.to === 's6').map((e) => e.from)).toEqual([r.forkId])
    expect(c.edges.find((e) => e.from === r.forkId && e.to === 's6')?.crossed?.why).toBe('No image key')
    // the way in (and the way back) now lead to the fork
    expect(c.edges.some((e) => e.from === 's5' && e.to === r.forkId)).toBe(true)
    // live: the fork is there with no way on yet, the crossed step hidden
    const live = liveCopy(c)
    expect(live.nodes.map((n) => n.id)).toContain(r.forkId)
    expect(live.nodes.map((n) => n.id)).not.toContain('s6')
  })
  it('a run moves to the fork after a cross-out, and follows only the ways not crossed out', () => {
    const r = crossEdits(copy(), 's4', crossed, ids())!
    const c = play(copy(), r)
    // before it was crossed out, the run went the "made" way
    let run = newRun('r1', copy(), 1)
    expect(run.at).toBe('s2')
    run = moveRun(run, copy(), { state: 'done', way: 'e3', now: 2 })
    expect(run.at).toBe('s4')
    run = crossRun(run, c, 's4', r.forkId, 3)
    expect(run.at).toBe('s2')
    expect(run.steps['s4']?.state).toBe('skipped')
    expect(run.steps['s2']?.state).toBe('done')
    // one live way left: done at the fork goes on by it
    expect(moveRun(run, c, { state: 'done', now: 4 }).at).toBe('s3')
    expect(firstStep(c)?.id).toBe('s2')
  })
  it('crossing back in brings the way back', () => {
    const c = play(copy(), crossEdits(copy(), 's4', crossed, ids()))
    const wf: Workflow = { id: 'w', title: 't', goal: '', copies: [c], log: [], version: 0, seq: 30, createdAt: 0, updatedAt: 0 }
    applyEdit(wf, { op: 'edge', copyId: 'c1', edgeId: 'e3', patch: { crossed: null } })
    expect(liveCopy(wf.copies[0]!).nodes.map((n) => n.id)).toContain('s4')
  })
  it('Plotter reads the crossed-out ways only at the fork the run is on, and the mapper sees them marked', () => {
    const r = crossEdits(copy(), 's4', crossed, ids())!
    const c = play(copy(), r)
    const wf: Workflow = { id: 'w', title: 'Game', goal: '', copies: [c], log: [], version: 1, seq: 30, createdAt: 0, updatedAt: 0 }
    let run = moveRun(newRun('r1', copy(), 1), copy(), { state: 'done', way: 'e3', now: 2 })
    run = crossRun(run, c, 's4', r.forkId, 3)
    const at = followNote(wf, run, (x) => x)
    expect(at).toContain('Crossed out here: "made": No image key (worth trying again if an image key)')
    expect(at).toContain('Next: "Buy a pack"')
    expect(at).not.toContain('Ways on')
    expect(checkBrief(wf, run, (x) => x)).toContain('Crossed out here (never reroute to it): "made"')
    const on = moveRun(run, c, { state: 'done', now: 4 })
    expect(followNote(wf, on, (x) => x)).not.toContain('Crossed out')
    expect(compactWorkflow(wf)).toContain('s2→s4 "made" (crossed out: No image key; worth trying again if an image key)')
  })
})

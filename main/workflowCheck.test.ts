import { describe, expect, it, vi } from 'vitest'
import { applyEdit, type Workflow } from '../shared/workflow'

vi.mock('electron', () => ({ app: { getPath: () => '.' } }))
vi.mock('./files', () => ({ writeAtomic: () => undefined }))
vi.mock('./openai', () => ({ oneJson: async () => ({}) }))
vi.mock('./workflow', () => ({ allWorkflows: () => [], getWorkflow: () => null, editWorkflow: () => undefined, isBuildPlan: (w: Workflow) => w.kind === 'build' }))

const { outline, validChange, changeEdits, checked } = await import('./workflowCheck')

const tip = (text: string): { text: string } => ({ text })
const wf = (): Workflow =>
  ({
    id: 'w1',
    title: 'Mod a game',
    goal: '',
    area: 'Modding',
    seq: 12,
    version: 7,
    log: [],
    createdAt: 1,
    updatedAt: 2,
    copies: [
      {
        id: 'c1',
        name: 'Yours',
        nodes: [
          { id: 's1', label: 'Start', kind: 'start' },
          { id: 's2', label: 'Clear old tests', kind: 'step', doneWhen: 'No old copies', tips: [tip('Delete scratch copies')] },
          { id: 's3', label: 'Copy it for each run', kind: 'step', tips: [tip('Copy the art too')] },
          { id: 's4', label: 'Brief the runs', kind: 'step', tool: 'brief', tips: [tip('Check targets'), tip('Name the measure'), tip('Same seeds')] },
          { id: 's5', label: 'Done', kind: 'end' }
        ],
        edges: [
          { id: 'e1', from: 's1', to: 's2' },
          { id: 'e2', from: 's2', to: 's3' },
          { id: 'e3', from: 's3', to: 's4' },
          { id: 'e4', from: 's4', to: 's5', label: 'ready' },
          { id: 'e5', from: 's4', to: 's2', loop: true }
        ]
      }
    ]
  }) as unknown as Workflow

const run = (w: Workflow, raw: Record<string, unknown>): Workflow => {
  const ch = validChange(w, raw, 'x')
  if (!ch) throw new Error('not valid')
  const next = structuredClone(w)
  for (const e of changeEdits(next, ch)) {
    const id = e.op === 'connect' && !e.edge.id ? { ...e, edge: { ...e.edge, id: `e${++next.seq}` } } : e
    if (applyEdit(next, id) === null) throw new Error(`edit failed: ${JSON.stringify(e)}`)
  }
  return next
}

describe('workflow check', () => {
  it('reads a workflow as steps with where they lead and numbered tips', () => {
    const t = outline(wf())
    expect(t).toContain('## w1 Mod a game (Modding)')
    expect(t).toContain('s4 Brief the runs [tool brief] → s5 (ready), s2 (back)')
    expect(t).toContain('  2. Name the measure')
    expect(t).toContain('s5 end: Done')
    expect(checked([wf(), { ...wf(), id: 'b', kind: 'build' }]).map((w) => w.id)).toEqual(['w1'])
  })

  it('merges two steps in a row into one that keeps both steps’ tips and leads on', () => {
    const w = run(wf(), { kind: 'merge', steps: ['s2', 's3'], label: 'Set up clean copies', doneWhen: 'A clean copy per run', why: 'done together' })
    const c = w.copies[0]!
    expect(c.nodes.map((n) => n.id)).toEqual(['s1', 's2', 's4', 's5'])
    expect(c.nodes[1]).toMatchObject({ label: 'Set up clean copies', doneWhen: 'A clean copy per run' })
    expect(c.nodes[1]!.tips!.map((x) => x.text)).toEqual(['Delete scratch copies', 'Copy the art too'])
    expect(c.edges.some((e) => e.from === 's2' && e.to === 's4')).toBe(true)
    expect(c.edges.some((e) => e.from === 's4' && e.to === 's2' && e.loop)).toBe(true)
  })

  it('refuses a merge that is not two steps in a row, or across different tools', () => {
    expect(validChange(wf(), { kind: 'merge', steps: ['s2', 's4'], label: 'x' }, 'x')).toBeNull()
    expect(validChange(wf(), { kind: 'merge', steps: ['s4', 's5'], label: 'x' }, 'x')).toBeNull()
    const w = wf()
    w.copies[0]!.nodes[2]!.tool = 'other'
    w.copies[0]!.nodes[1]!.tool = 'mine'
    expect(validChange(w, { kind: 'merge', steps: ['s2', 's3'], label: 'x' }, 'x')).toBeNull()
    // a step something else also leads into stays its own
    const w2 = wf()
    w2.copies[0]!.edges.push({ id: 'e9', from: 's1', to: 's3' })
    expect(validChange(w2, { kind: 'merge', steps: ['s2', 's3'], label: 'x' }, 'x')).toBeNull()
    expect(validChange(wf(), { kind: 'merge', steps: ['s3', 's4'], label: 'x' }, 'x')).not.toBeNull()
  })

  it('splits a step by its tips, the new part taking its way on and the way back', () => {
    const w = run(wf(), { kind: 'split', step: 's4', parts: [{ label: 'Check the targets', tips: [1] }, { label: 'Write the briefs', doneWhen: 'Briefs sent', tips: [2, 2] }], why: 'two jobs' })
    const c = w.copies[0]!
    const s4 = c.nodes.find((n) => n.id === 's4')!
    const s13 = c.nodes.find((n) => n.id === 's13')!
    expect(s4.label).toBe('Check the targets')
    expect(s4.tool).toBe('brief')
    // tip 3, left out, stays with the first part
    expect(s4.tips!.map((x) => x.text)).toEqual(['Check targets', 'Same seeds'])
    expect(s13).toMatchObject({ label: 'Write the briefs', doneWhen: 'Briefs sent', kind: 'step' })
    expect(s13.tips!.map((x) => x.text)).toEqual(['Name the measure'])
    const from = (id: string): string[] => c.edges.filter((e) => e.from === id).map((e) => e.to).sort()
    expect(from('s4')).toEqual(['s13'])
    expect(from('s13')).toEqual(['s2', 's5'])
  })

  it('refuses a split of a step with fewer than two tips or a part with no tips', () => {
    expect(validChange(wf(), { kind: 'split', step: 's2', parts: [{ label: 'a', tips: [1] }, { label: 'b', tips: [] }] }, 'x')).toBeNull()
    expect(validChange(wf(), { kind: 'split', step: 's4', parts: [{ label: 'a', tips: [1, 2, 3] }, { label: 'b', tips: [3] }] }, 'x')).toBeNull()
  })
})

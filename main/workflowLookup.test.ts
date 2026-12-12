import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Workflow, WorkflowEdit } from '../shared/workflow'

const edits: { id: string; edits: WorkflowEdit[] }[] = []
let store: Workflow[] = []

vi.mock('./workflow', () => ({
  allWorkflows: () => store,
  getWorkflow: (id: string) => store.find((w) => w.id === id) ?? null,
  isBuildPlan: (w: Workflow) => w.kind === 'build',
  editWorkflow: (id: string, e: WorkflowEdit[]) => {
    edits.push({ id, edits: e })
    return { workflow: store.find((w) => w.id === id), ops: [] }
  }
}))

const { lookupText, addTip, workflowsLine, workflowsBrief, workflowsForSkill, plannerNow } = await import('./workflowLookup')

const mod = (): Workflow =>
  ({
    id: 'd0eciao1',
    title: 'Mod a game or app to experiment',
    goal: 'Change a copy and keep what was learned',
    area: 'Modding',
    seq: 0,
    version: 1,
    log: [],
    createdAt: 1,
    updatedAt: 2,
    copies: [
      {
        id: 'c1',
        name: 'Yours',
        nodes: [
          { id: 's1', label: 'A game to change', kind: 'start' },
          { id: 's6', label: 'Copy it for each experiment', kind: 'step', doneWhen: 'Each copy started and seen with its art', tips: [{ text: 'Copy with robocopy, not git clone.', when: 'Art outside git' }] },
          { id: 's3', label: 'Unpack into a lab folder', kind: 'step', tool: 'mod-game' },
          { id: 's9', label: 'Judge and compare', kind: 'step' },
          { id: 's11', label: 'Learned', kind: 'end' }
        ],
        edges: [
          { id: 'e1', from: 's1', to: 's3' },
          { id: 'e2', from: 's3', to: 's6' },
          { id: 'e3', from: 's6', to: 's9' },
          { id: 'e4', from: 's9', to: 's11' }
        ]
      }
    ]
  }) as unknown as Workflow

beforeEach(() => {
  edits.length = 0
  store = [mod(), { ...mod(), id: 'b1', title: 'Build: a game', kind: 'build', area: 'Games' } as Workflow]
})

describe('workflow look-ups', () => {
  it('names the workflows in one line, leaving out build plans, and nothing when there are none', () => {
    expect(workflowsLine()).toContain('1 workflow for kinds of work (Modding)')
    expect(workflowsBrief()).toContain('(Modding)')
    store = []
    expect(workflowsLine()).toBe('')
    expect(workflowsBrief()).toBe('')
  })

  it('lists, then gives the steps in order, then one step with its tips and the next', () => {
    expect(lookupText({})).toContain('d0eciao1 "Mod a game or app to experiment" · Modding · 3 steps')
    expect(lookupText({})).not.toContain('Build: a game')
    const steps = lookupText({ workflow: 'modding' })
    expect(steps.indexOf('s3 Unpack')).toBeLessThan(steps.indexOf('s6 Copy'))
    expect(steps).toContain('s6 Copy it for each experiment (1 tip)')
    expect(steps).not.toContain('robocopy')
    const step = lookupText({ workflow: 'd0eciao1', step: 'copy experiment' })
    expect(step).toContain('(2 of 3)')
    expect(step).toContain('- Copy with robocopy, not git clone. (when: Art outside git)')
    expect(step).toContain('Next: s9 "Judge and compare"')
  })

  it('adds a tip to its step, marked as pointed out, and never twice', () => {
    expect(addTip({ workflow: 'mod', step: 's9', text: 'Give the judge copies with art.', pointed_out: true }, 'Battle lab', 'Plotter')).toContain('Judge and compare')
    const patch = (edits[0]!.edits[0] as { patch: { tips: { text: string; source: { title: string } }[] } }).patch
    expect(patch.tips[0]!.source.title).toBe('You pointed it out: Battle lab')
    expect(addTip({ workflow: 'mod', step: 's6', text: 'copy with robocopy, not git clone.' }, 'x', 'Plotter')).toContain('already there')
    expect(edits).toHaveLength(1)
    expect(addTip({ workflow: 'mod', step: 'nothing like it', text: 'x' }, 'x', 'Plotter')).toContain('No such step')
  })

  it('hands a skill the workflows that use it, as their steps', () => {
    const got = workflowsForSkill('mod-game')
    expect(got).toContain('s6 Copy it for each experiment (1 tip)')
    expect(got).not.toContain('Open a step (step)')
    expect(workflowsForSkill('study-game')).toBe('')
  })

  it('hands over each workflow with its step names when opened', () => {
    expect(plannerNow()).toContain('d0eciao1 "Mod a game or app to experiment" · Modding: s3 Unpack into a lab folder · s6 Copy it for each experiment · s9 Judge and compare')
    store = []
    expect(plannerNow()).toBe('')
  })
})

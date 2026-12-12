import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const home = mkdtempSync(join(tmpdir(), 'plotter-trees-'))
vi.mock('electron', () => ({ app: { getPath: () => home }, BrowserWindow: { getAllWindows: () => [] }, Notification: class {}, nativeImage: {} }))
vi.mock('./store', () => ({ getChat: () => undefined, listChats: () => [], readSettings: () => ({}), writeChatFile: () => undefined }))
vi.mock('./files', () => ({ writeAtomic: (f: string, t: string) => writeFileSync(f, t) }))
vi.mock('./projects', () => ({ listProjects: () => [] }))
vi.mock('./appEvents', async (actual) => ({ ...(await actual<object>()), needsYou: () => undefined, workflowOps: () => undefined, workflowRun: () => undefined }))
vi.mock('@private/main/company', () => ({ companyIdOf: () => 'co' }))
vi.mock('@private/main/roles', () => ({ listRoles: () => [] }))

const { createWorkflow, editWorkflow, getWorkflow, treesNote, workflowTools, TREES_MAX } = await import('./workflow')

const run = async (tools: ReturnType<typeof workflowTools>, name: string, args: Record<string, unknown>): Promise<{ output: string; run?: { switch?: { from: string; to: string } } }> =>
  tools.find((t) => t.name === name)!.run(args, new AbortController().signal)

describe('trees: offering one the user has before a new map', () => {
  // a tree the user already has: a fork with two ways
  const tree = createWorkflow({ title: 'Mobile game' })
  editWorkflow(tree.id, [
    { op: 'goal', goal: 'Ship a small mobile game', area: 'Mobile game' },
    { op: 'add', copyId: 'c1', node: { id: 's1', label: 'Idea', kind: 'start' } },
    { op: 'add', copyId: 'c1', node: { id: 's2', label: 'Art style?', kind: 'decision' } }
  ], 'user')

  it('lists the trees (with their type of work) only while the new map is empty', () => {
    const fresh = createWorkflow({ title: 'New' })
    const note = treesNote(fresh.id)
    expect(note).toContain(`${tree.id} "Mobile game" · Mobile game · Ship a small mobile game`)
    expect(note).toContain('Types of work in use (reuse one with set_goal): Mobile game')
    expect(note).not.toContain(fresh.id)
    editWorkflow(fresh.id, [{ op: 'add', copyId: 'c1', node: { id: 's1', label: 'Start', kind: 'start' } }], 'user')
    expect(treesNote(fresh.id)).not.toBe('')
    editWorkflow(fresh.id, [{ op: 'add', copyId: 'c1', node: { id: 's2', label: 'Write it', kind: 'step' } }], 'user')
    expect(treesNote(fresh.id)).toBe('')
    expect(TREES_MAX).toBe(30)
  })

  it('use_tree swaps the empty map for the tree, and the tools then work on the tree', async () => {
    const fresh = createWorkflow({ title: 'Another' })
    const tools = workflowTools(fresh.id)
    // not found: the trees come back, so it can pick again in the same reply
    expect(JSON.parse((await run(tools, 'use_tree', { tree: 'Board game' })).output).error).toContain(`${tree.id} "Mobile game"`)
    // by its title, as the mapper named it in the chat
    const r = await run(tools, 'use_tree', { tree: '“Mobile game”' })
    expect(r.run?.switch).toEqual({ from: fresh.id, to: tree.id })
    expect(r.output).toContain('Art style?')
    expect(getWorkflow(fresh.id)).toBeNull()
    await run(tools, 'set_goal', { goal: 'Ship it on both stores' })
    expect(getWorkflow(tree.id)?.goal).toBe('Ship it on both stores')
    expect(getWorkflow(tree.id)?.area).toBe('Mobile game')
  })

  it('never swaps a map that has steps, and says which types are in use when a new one is set', async () => {
    const drawn = createWorkflow({ title: 'Drawn' })
    editWorkflow(drawn.id, [{ op: 'add', copyId: 'c1', node: { id: 's1', label: 'Write it', kind: 'step' } }], 'user')
    const tools = workflowTools(drawn.id)
    expect((await run(tools, 'use_tree', { tree: tree.id })).output).toContain('steps already')
    expect(getWorkflow(drawn.id)).not.toBeNull()
    expect(JSON.parse((await run(tools, 'set_goal', { area: 'Mobile games' })).output).types_in_use).toEqual(['Mobile game'])
  })

  it('combining: reads the other tree by title, and deletes it only through retire_tree', async () => {
    const other = createWorkflow({ title: 'Sprites for the platformer' })
    editWorkflow(other.id, [{ op: 'add', copyId: 'c1', node: { id: 's1', label: 'Buy a pack', kind: 'step' } }], 'user')
    const tools = workflowTools(tree.id)
    expect((await run(tools, 'read_tree', { tree: 'Sprites for the platformer' })).output).toContain('Buy a pack')
    expect(getWorkflow(other.id)).not.toBeNull()
    expect(JSON.parse((await run(tools, 'retire_tree', { tree: tree.id })).output).error).toBeTruthy()
    expect(JSON.parse((await run(tools, 'retire_tree', { tree: other.id })).output).deleted).toBe('Sprites for the platformer')
    expect(getWorkflow(other.id)).toBeNull()
  })
})

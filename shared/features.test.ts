import { describe, expect, it } from 'vitest'
import { boardRows, buildRows, rowLine, workflowRows } from './features'
import type { BuildItem, ChatSummary } from './api'
import type { WorkflowSummary } from './workflow'

const chat = (id: string, more: Partial<ChatSummary> = {}): ChatSummary => ({ id, title: `Chat ${id}`, updatedAt: 0, ...more })
const item = (kind: BuildItem['kind'], chatId: string, updatedAt: number, title: string = kind): BuildItem => ({ kind, id: `${kind}-${chatId}-${updatedAt}`, title, chatId, screens: 0, updatedAt })

describe('the top bar’s feature menus', () => {
  it('groups a chat’s flow and prototype into one build, named after its newest piece (research is its brainstorm’s)', () => {
    const rows = buildRows([item('flow', 'a', 5, 'Catnap flow'), item('research', 'a', 2), item('prototype', 'a', 9, 'Catnap rooms'), item('flow', 'b', 7, 'Shop flow')], [chat('a'), chat('b')], 'b')
    expect(rows.map((r) => [r.id, r.title, r.note, r.here])).toEqual([
      ['a', 'Catnap rooms', 'Map · Screens', false],
      ['b', 'Shop flow', 'Map', true]
    ])
    expect(rows[0]!.chatTitle).toBe('Chat a')
  })

  it('lists the project’s boards newest first, and only the open chat’s outside a project', () => {
    const chats = [chat('a', { projectId: 'p', board: 3, updatedAt: 1 }), chat('b', { projectId: 'p', board: 0, updatedAt: 4 }), chat('c', { projectId: 'p' }), chat('d', { board: 1 }), chat('e', { projectId: 'p', board: 2, archived: true })]
    expect(boardRows(chats, 'p', 'a').map((r) => [r.id, r.note, r.here])).toEqual([
      ['b', '0 notes', false],
      ['a', '3 notes', true]
    ])
    expect(boardRows(chats, undefined, 'd').map((r) => r.id)).toEqual(['d'])
    expect(boardRows(chats, undefined, 'c')).toEqual([])
    // a chat with research and no notes has a brainstorm too
    expect(boardRows(chats, 'p', 'a', [item('research', 'c', 9)]).map((r) => [r.id, r.note])).toEqual([
      ['c', '0 references'],
      ['b', '0 notes'],
      ['a', '3 notes']
    ])
  })

  it('marks the workflows made in the open chat', () => {
    const wf = (id: string, chatId: string, updatedAt: number): WorkflowSummary => ({ id, title: id, goal: '', chatId, chatTitle: chatId, copies: [], routes: [], updatedAt })
    expect(workflowRows([wf('w1', 'a', 1), wf('w2', 'b', 3)], 'a').map((r) => [r.id, r.here])).toEqual([
      ['w2', false],
      ['w1', true]
    ])
  })
  it('names the chat under a row only when it is not the row’s own name', () => {
    const row = { kind: 'board' as const, id: 'b', title: 'Test brainstorm', chatTitle: 'Test brainstorm', note: '3 notes', here: false, updatedAt: 1 }
    expect(rowLine(row)).toBe('3 notes')
    expect(rowLine({ ...row, title: 'Catnap Rooms', chatTitle: 'Level ideas' })).toBe('Level ideas · 3 notes')
    expect(rowLine({ ...row, here: true })).toBe('This chat · 3 notes')
  })
})

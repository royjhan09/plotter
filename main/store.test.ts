import { describe, expect, it, vi } from 'vitest'
import type { Chat } from '../shared/api'

vi.mock('electron', () => ({ app: { getPath: () => '.' }, safeStorage: {} }))
const { oldRunCosts, oldSharedAsks } = await import('./store')

const wrapped = `<plotter_chat title="Catnap">
[You] I want a cat puzzle game

[Plotter] Sounds fun.
Gentle or hard?

[You] Gentle. Build it.
</plotter_chat>

You are Claude Code in the user's chat in Plotter…`

describe("Claude Code's old log turns", () => {
  it('read as the user’s own words with the chat folded under them', () => {
    const chat = { id: 'l', kind: 'claude', parentId: 'p', title: 'Log', messages: [{ id: 'a', role: 'user', text: wrapped, at: 1 }], createdAt: 1, updatedAt: 1 } as unknown as Chat
    const m = oldSharedAsks(chat).messages[0]!
    expect(m.text).toBe('Gentle. Build it.')
    expect(m.from).toMatchObject({ kind: 'chat', chat: 'Catnap', count: 3 })
    expect(m.from!.text.startsWith('[You] I want')).toBe(true)
  })

  it('leave other chats as they are', () => {
    const chat = { id: 'c', title: 'Chat', messages: [{ id: 'a', role: 'user', text: wrapped, at: 1 }], createdAt: 1, updatedAt: 1 } as unknown as Chat
    expect(oldSharedAsks(chat)).toBe(chat)
  })
})

describe("Claude Code's old turn costs", () => {
  const turn = (id: string, costUsd: number, sessionCostUsd?: number) => ({ id, role: 'assistant', text: id, at: 1, cc: { state: 'done', steps: [], startedAt: 1, usage: { calls: 1, input: 1, cached: 0, output: 1, costUsd, ...(sessionCostUsd !== undefined ? { sessionCostUsd } : {}) } } })
  it('read the running totals as each turn’s own cost, a drop starting a new session', () => {
    const chat = { id: 'l', kind: 'claude', title: 'Log', messages: [turn('a', 3.38), turn('b', 4.66), turn('c', 5.31), turn('d', 0.5), turn('e', 0.7, 2)], createdAt: 1, updatedAt: 1 } as unknown as Chat
    const costs = oldRunCosts(chat).messages.map((m) => [m.cc!.usage!.costUsd, m.cc!.usage!.sessionCostUsd])
    expect(costs).toEqual([[3.38, 3.38], [1.28, 4.66], [0.65, 5.31], [0.5, 0.5], [0.7, 2]])
  })
  it('read Claude Code’s answers in a Plotter chat the same way, and leave new ones as they are', () => {
    const chat = { id: 'p', title: 'Plan', messages: [{ id: 'a', role: 'assistant', speaker: 'claude', text: 'a', at: 1, usage: { calls: 1, input: 1, cached: 0, output: 1, costUsd: 0.35 } }, { id: 'b', role: 'assistant', speaker: 'claude', text: 'b', at: 2, usage: { calls: 1, input: 1, cached: 0, output: 1, costUsd: 3.38 } }], createdAt: 1, updatedAt: 1 } as unknown as Chat
    expect(oldRunCosts(chat).messages.map((m) => m.usage!.costUsd)).toEqual([0.35, 3.03])
    const fresh = oldRunCosts(chat)
    expect(oldRunCosts(fresh)).toBe(fresh)
  })
})

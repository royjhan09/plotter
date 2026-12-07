import { describe, expect, it, vi } from 'vitest'
import type { Chat } from '../shared/api'

vi.mock('electron', () => ({ app: { getPath: () => '.' }, safeStorage: {} }))
const { oldSharedAsks } = await import('./store')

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

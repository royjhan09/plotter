import { describe, expect, it } from 'vitest'
import { applyDecided, decidedIn, decidedNote, routeDecided, type Decision } from './decisions'

const d = (id: string, text: string, topic = 'Game'): Decision => ({ id, topic, text, at: 1, by: 'chat' })

describe('one Decided list', () => {
  it('reads facts about the user from a reply', () => {
    const items = decidedIn('Sure.\n```decided\n[{"topic":"Setup","text":"Uses a Galaxy phone","about":"you"},{"topic":"Game","text":"Cats on a grid"}]\n```')
    expect(items).toEqual([{ topic: 'Setup', text: 'Uses a Galaxy phone', about: 'you' }, { topic: 'Game', text: 'Cats on a grid' }])
  })

  it('sends each item where it lives: About you, the project, or the chat', () => {
    const items = [{ text: 'Likes cats', about: 'you' as const }, { text: 'Free at first' }, { replaces: 'd2', text: 'Gentle start' }, { undo: 'y3' }, { replaces: 'p1', text: 'Android first' }]
    const inProject = routeDecided(items, true)
    expect(inProject.you).toEqual([items[0], items[3]])
    expect(inProject.project).toEqual([items[1], items[4]])
    expect(inProject.chat).toEqual([items[2]])
    expect(routeDecided([{ text: 'Free at first' }], false).chat).toHaveLength(1)
  })

  it('gives each list its own ids and keeps the chat a shared one came from', () => {
    const r = applyDecided([d('p1', 'Android first')], [{ topic: 'Money', text: 'Free at first' }], 'm9', 5, 'project', 'c1')
    expect(r.list[1]).toEqual({ id: 'p2', topic: 'Money', text: 'Free at first', at: 5, by: 'chat', msgId: 'm9', chatId: 'c1' })
    expect(applyDecided([], [{ text: 'Likes cats' }], 'm1', 5, 'you').list[0]!.id).toBe('y1')
    expect(applyDecided([], [{ text: 'Cats' }], 'm1', 5).list[0]).not.toHaveProperty('chatId')
  })

  it('reads back as one note, each list capped', () => {
    const note = decidedNote({ you: [d('y1', 'Likes cats', 'Taste')], project: [d('p1', 'Android first')], projectName: 'Catnap', chat: [d('d1', 'Gentle start')] })
    expect(note).toContain('About the user (lasting facts, from every chat):\n- y1 | Taste | Likes cats')
    expect(note).toContain('Decided in the project "Catnap" (every chat in it shares this list):\n- p1 | Game | Android first')
    expect(note).toContain('Decided in this chat before it joined the project:\n- d1 | Game | Gentle start')
    expect(decidedNote({ chat: [] })).toBe('')
    const many = Array.from({ length: 200 }, (_, i) => d(`y${i + 1}`, `A fact about the user number ${i + 1}`))
    expect(decidedNote({ you: many })).toMatch(/the newest \d+ of 200/)
  })
})

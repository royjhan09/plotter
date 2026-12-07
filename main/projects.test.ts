import { describe, expect, it, vi } from 'vitest'
import type { Project } from '../shared/api'

vi.mock('electron', () => ({ app: { getPath: () => '.' }, safeStorage: {} }))
const { notesToDecisions } = await import('./projects')
const { memoriesToAboutYou } = await import('./store')

describe('old notes and memories become decisions, once', () => {
  it("turns a project's shared notes into its decisions under Notes", () => {
    const old = { id: 'a', name: 'Catnap', createdAt: 1, updatedAt: 1, notes: [{ id: 'n1', text: 'Android first', by: 'Chat', at: 3 }, { id: 'n2', text: 'Free at first', by: 'You', at: 4 }, { id: 'n3', text: '  ' }] } as unknown as Project
    const p = notesToDecisions(old)
    expect(p).toHaveProperty('notes', [])
    expect(p.decisions).toEqual([
      { id: 'p1', topic: 'Notes', text: 'Android first', at: 3, by: 'chat' },
      { id: 'p2', topic: 'Notes', text: 'Free at first', at: 4, by: 'you' }
    ])
    // already converted: left as it is
    expect(notesToDecisions(p)).toBe(p)
  })

  it('keeps what the project already decided and never doubles it', () => {
    const old = { id: 'a', name: 'Catnap', createdAt: 1, updatedAt: 1, decisions: [{ id: 'p1', topic: 'Game', text: 'Android first', at: 1, by: 'chat' }], notes: [{ text: 'android first' }, { text: 'Cats' }] } as unknown as Project
    expect(notesToDecisions(old).decisions!.map((x) => x.id)).toEqual(['p1', 'p2'])
  })

  it('turns saved memories into About you', () => {
    expect(memoriesToAboutYou([{ text: 'Studies for 컴활 2급', at: 7 }, { text: '' }, {}])).toEqual([{ id: 'y1', topic: 'General', text: 'Studies for 컴활 2급', at: 7, by: 'chat' }])
    // a memory saved later by an older build joins what is there, once
    const have = [{ id: 'y1', topic: 'Taste', text: 'Likes cats', at: 1, by: 'you' as const }]
    expect(memoriesToAboutYou([{ text: 'likes cats' }, { text: 'Has a Galaxy phone', at: 9 }], have).map((d) => d.id)).toEqual(['y1', 'y2'])
  })
})

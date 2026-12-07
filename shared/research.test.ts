import { describe, expect, it } from 'vitest'
import { applyResearch, cleanRef, embedUrl, keepRef, momentUrl, newResearch, pickIdea, researchCounts, researchNote, youtubeId } from './research'

const base = newResearch('x1', 'c1', 'Meowdoku', 1)

describe('references', () => {
  it('reads YouTube links of every shape and plays only their moment', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(youtubeId('https://itch.io/game')).toBeNull()
    expect(embedUrl({ url: 'https://youtu.be/dQw4w9WgXcQ', start: 12, end: 20 })).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&start=12&end=20')
    expect(embedUrl({ url: 'https://store.steampowered.com/app/1' })).toBeNull()
    expect(momentUrl({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 65 })).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=65s')
  })

  it('cleans what the AI sends and refuses a reference with no link', () => {
    expect(cleanRef({ title: 'x', url: 'file:///c:/a' }, 'r1', 5)).toBeNull()
    const r = cleanRef({ title: 'Stage stats popup', url: 'https://youtu.be/dQw4w9WgXcQ', start: 41.6, end: 30, tags: ['hook', 'nope', 'hook'], shows: 'A "82% passed" card after a stage' }, 'r1', 5)!
    // an end before the start is dropped, and a moment with only its start plays a short clip
    expect(r).toMatchObject({ kind: 'video', start: 42, end: 54, tags: ['hook'], site: 'youtu.be', frames: [] })
    expect(cleanRef({ title: 'Store page', url: 'https://example.com/game', start: 5 }, 'r2', 5)).not.toHaveProperty('end')
    // a long text is cut at a word with an ellipsis, never mid-word
    const long = cleanRef({ title: 'Free and commercial projects allowed, credit required, no resale of the sprites themselves '.repeat(2), url: 'https://example.com' }, 'r3', 5)!
    expect(long.title.length).toBeLessThanOrEqual(100)
    expect(long.title).toMatch(/ [a-z]+…$/i)
  })

  it('keeps the same moment once, with the frames it already had', () => {
    const one = cleanRef({ title: 'Clear chime', url: 'https://youtu.be/dQw4w9WgXcQ', start: 10, tags: ['sound'] }, 'r1', 5)!
    let { research } = keepRef(base, { ...one, frames: ['f.jpg'] }, 6)
    const again = cleanRef({ title: 'Clear chime, closer', url: 'https://youtu.be/dQw4w9WgXcQ', start: 12 }, 'r2', 7)!
    const kept = keepRef(research, again, 8)
    research = kept.research
    expect(research.refs).toHaveLength(1)
    expect(kept.ref).toMatchObject({ id: 'r1', title: 'Clear chime, closer', frames: ['f.jpg'] })
  })
})

describe('the board', () => {
  const withRef = keepRef(base, cleanRef({ title: 'Popup', url: 'https://youtu.be/dQw4w9WgXcQ' }, 'r1', 2)!, 2).research

  it('writes only the sections sent, refs only to kept references', () => {
    let r = applyResearch(withRef, { why: { hooks: [{ text: 'Stage stats make a pass feel earned', refs: ['r1', 'r9'] }, ''] } }, 3)
    expect(r.why.hooks).toEqual([{ text: 'Stage stats make a pass feel earned', refs: ['r1'] }])
    r = applyResearch(r, { ideas: [{ title: 'Cat room', text: 'Coins furnish the cat’s room', kind: 'system', ai: 'take' }] }, 4)
    expect(r.why.hooks).toHaveLength(1)
    expect(r.ideas[0]).toMatchObject({ id: 'i1', title: 'Cat room', ai: 'take' })
    expect(researchCounts(r)).toEqual({ refs: 1, why: 1, ideas: 1, made: 0 })
  })

  it('keeps the user’s pick when the ideas are written again', () => {
    let r = applyResearch(withRef, { ideas: [{ title: 'Cat room', text: 'a' }, { title: 'Daily puzzle', text: 'b' }] }, 3)
    r = pickIdea(r, 'i2', 'take', 4)
    r = applyResearch(r, { ideas: [{ title: 'daily puzzle', text: 'b, sharper' }, { title: 'Zen mode', text: 'c' }] }, 5)
    expect(r.ideas.map((x) => [x.id, x.pick])).toEqual([['i2', 'take'], ['i3', undefined]])
    // the same pick again clears it
    expect(pickIdea(r, 'i2', 'take', 6).ideas[0]).not.toHaveProperty('pick')
    // picks the user gave in the chat are set as they said (never toggled), unknown ids and picks ignored
    r = applyResearch(r, { picks: [{ id: 'i2', pick: 'take' }, { id: 'i3', pick: 'skip' }, { id: 'i9', pick: 'take' }, { id: 'i3', pick: 'nope' }] }, 7)
    expect(r.ideas.map((x) => [x.id, x.pick])).toEqual([['i2', 'take'], ['i3', 'skip']])
  })

  it('keeps assets with a real link and a safe picture', () => {
    const r = applyResearch(base, { assets: [{ title: 'Cozy cat pack', url: 'https://itch.io/x', store: 'itch.io', price: '$4.99', picture: 'http://img' }, { title: 'No link' }], team: [{ name: 'Pixel artist', why: 'Cats and rooms', skills: ['pixel-cats'] }, { why: 'nameless' }] }, 3)
    expect(r.assets).toEqual([{ id: 'a1', title: 'Cozy cat pack', url: 'https://itch.io/x', store: 'itch.io', price: '$4.99' }])
    expect(r.team).toEqual([{ name: 'Pixel artist', why: 'Cats and rooms', skills: ['pixel-cats'] }])
  })

  it('reads back to the AI in short lines', () => {
    const r = pickIdea(applyResearch(withRef, { ideas: [{ title: 'Cat room', text: 'Coins furnish it' }] }, 3), 'i1', 'maybe', 4)
    expect(researchNote(r)).toContain('- i1 Cat room [user: maybe]: Coins furnish it')
    expect(researchNote(r)).toContain('- r1 [core] Popup')
  })
})

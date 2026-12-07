import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

const root = mkdtempSync(join(tmpdir(), 'plotter-research-'))
const events: string[] = []
// a picture as electron would give it: the bytes of its data URL, as they are
const image = (data: string) => ({ isEmpty: () => !data, getSize: () => ({ width: 768, height: 432 }), resize: () => image(data), toJPEG: () => Buffer.from(data) })
vi.mock('electron', () => ({ app: { getPath: () => root }, nativeImage: { createFromDataURL: (d: string) => image(d.split(',')[1] ?? '') } }))
vi.mock('./appEvents', () => ({ researchChanged: (_id: string, chatId: string) => events.push(chatId) }))
vi.mock('./store', () => ({ getChat: (id: string) => ({ id, title: 'Make a game like Meowdoku', projectId: 'p1' }) }))
const { rememberPictures } = await import('./seen')
const { allReferences, pickResearchIdea, researchOf, researchStill, researchTools } = await import('./research')

const signal = new AbortController().signal
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('research on disk', () => {
  it('keeps references with the frames the AI saw, once each', async () => {
    const [f1, f2] = rememberPictures('https://youtu.be/dQw4w9WgXcQ', [{ data: 'data:image/jpeg;base64,AAAA', t: 41 }, { data: 'data:image/jpeg;base64,BBBB', t: 50 }])
    const [keep] = researchTools('c1')
    const out = await keep!.run({ research: 'Meowdoku', refs: [{ title: 'Stage stats', url: 'https://youtu.be/dQw4w9WgXcQ', start: 41, frames: [f1, f2, 'f999'], shows: '82% passed', why: 'A pass feels earned', tags: ['hook'] }, { title: 'no link', url: 'nope' }] }, signal)
    expect(JSON.parse(out.output)).toEqual({ kept: ['r1'], total: 1, framesGone: ['f999'] })
    expect(out.run).toMatchObject({ kind: 'research', code: 'c1' })
    const r = researchOf('c1')!
    expect(r).toMatchObject({ title: 'Meowdoku', projectId: 'p1' })
    expect(r.refs[0]!.frames).toHaveLength(2)
    // a frame is a file of its own, read back as a still; a name outside its folder is refused
    expect(researchStill(r.refs[0]!.frames[0]!)).toMatch(/^data:image\/jpeg;base64,/)
    expect(researchStill('../../secret.jpg')).toBeNull()
    expect(existsSync(join(root, 'research', 'files', r.refs[0]!.frames[0]!))).toBe(true)
    expect(allReferences()[0]).toMatchObject({ research: 'Meowdoku', chatId: 'c1' })
    expect(events.every((c) => c === 'c1')).toBe(true)
  })

  it('writes sections and keeps the user’s picks', async () => {
    const [, write] = researchTools('c1')
    await write!.run({ why: { hooks: [{ text: 'Stats after a stage', refs: ['r1'] }] }, ideas: [{ title: 'Cat room', text: 'Coins furnish it', ai: 'take' }] }, signal)
    const r = researchOf('c1')!
    pickResearchIdea(r.id, 'i1', 'maybe')
    await write!.run({ assets: [{ title: 'Cozy cats', store: 'itch.io', url: 'https://itch.io/cats' }] }, signal)
    const now = researchOf('c1')!
    expect(now.why.hooks).toEqual([{ text: 'Stats after a stage', refs: ['r1'] }])
    expect(now.ideas[0]).toMatchObject({ pick: 'maybe', ai: 'take' })
    expect(now.assets).toHaveLength(1)
  })
})

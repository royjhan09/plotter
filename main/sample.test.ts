import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

const root = mkdtempSync(join(tmpdir(), 'plotter-sample-'))
const events: unknown[] = []
vi.mock('electron', () => ({ app: { getPath: () => root }, safeStorage: {} }))
vi.mock('./appEvents', () => ({ sampleChanged: (chatId: string) => events.push(chatId) }))
vi.mock('./build', () => ({ joinProject: () => undefined }))
const { getSample, saveSample, sampleFile, sampleTools, SAMPLE_MAX } = await import('./sample')

const signal = new AbortController().signal
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe("a chat's playable sample", () => {
  it('is kept as its page and replaced by the next one', () => {
    expect(getSample('c1')).toBeNull()
    saveSample('c1', 'Catnap Rooms', ' <p>one</p> ')
    expect(getSample('c1')).toMatchObject({ chatId: 'c1', title: 'Catnap Rooms', html: '<p>one</p>' })
    // the page is a file of its own, for Claude Code to read
    expect(readFileSync(sampleFile('c1'), 'utf8')).toBe('<p>one</p>')
    saveSample('c1', '', '<p>two</p>')
    expect(getSample('c1')).toMatchObject({ title: 'Catnap Rooms', html: '<p>two</p>' })
    expect(events).toEqual(['c1', 'c1'])
  })

  it('refuses an empty or oversized page', () => {
    expect(() => saveSample('c2', 'X', '  ')).toThrow(/empty/)
    expect(() => saveSample('c2', 'X', 'a'.repeat(SAMPLE_MAX + 1))).toThrow(/too long/)
    expect(getSample('c2')).toBeNull()
  })

  it('saves and reads through its tools, with a card that opens it', async () => {
    const [save, read] = sampleTools('c3')
    const r = await save!.run({ title: 'Box Cat', html: '<main>cat</main>' }, signal)
    expect(r.run).toMatchObject({ kind: 'sample', title: 'Sample: Box Cat', code: 'c3' })
    expect(JSON.parse((await read!.run({}, signal)).output)).toEqual({ title: 'Box Cat', html: '<main>cat</main>' })
    expect(JSON.parse((await sampleTools('none')[1]!.run({}, signal)).output)).toHaveProperty('error')
  })
})

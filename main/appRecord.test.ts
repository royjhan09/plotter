import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { appRecordAt, sizeOf, windowEvent } from './appRecord'
import { dayOf } from './callRecord'

describe('appRecord', () => {
  let dir = ''
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'apprec-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('notes events into the folder it is given and rolls them up by kind and name', () => {
    // each record keeps its own folder: one still writing late never lands in the next test's
    const at = join(dir, 'events')
    const r = appRecordAt(() => at)
    r.note({ kind: 'open', name: 'Notes' })
    r.note({ kind: 'open', name: 'Notes' })
    r.note({ kind: 'start', name: 'window', ms: 900 })
    r.record.flush()
    const [today] = r.record.rollups(dayOf(Date.now()))
    expect(today?.r['open|Notes']?.n).toBe(2)
    expect(today?.r['start|window']?.slowest).toBe(900)
    // another reader of the same folder (the tool that built the app) sees the same
    expect(appRecordAt(() => at).record.since(0)).toHaveLength(3)
  })

  it('times a paid call and notes whether it went through, with dollars only where the answer gives them', async () => {
    const at = dir
    const r = appRecordAt(() => at)
    await r.paid('images', async () => ({ cost: 0.02 }), (a) => ({ usd: a.cost }))
    await expect(r.paid('images', async () => Promise.reject(new Error('down')))).rejects.toThrow('down')
    const [ok, failed] = r.record.since(0)
    expect(ok).toMatchObject({ kind: 'paid', name: 'images', ok: true, usd: 0.02 })
    expect(failed).toMatchObject({ kind: 'paid', ok: false })
    expect(failed?.usd).toBeUndefined()
    r.record.flush()
  })

  it('keeps only what a window may report, cleaned', () => {
    expect(windowEvent('delete', 'x')).toBeNull()
    expect(windowEvent('slow', 'Notes', 3.4, 120.6)).toEqual({ kind: 'slow', name: 'Notes', n: 3, ms: 121 })
    expect(windowEvent('use', 'x'.repeat(200), -1, Number.NaN)).toEqual({ kind: 'use', name: 'x'.repeat(80) })
    // a desktop app times its first paint from the process's start, a web app from the page's
    expect(windowEvent('start', 'paint', undefined, 300, () => 1234.4)?.ms).toBe(1234)
    expect(windowEvent('start', 'paint', undefined, 300)?.ms).toBe(300)
  })

  it('measures a folder, following no links', async () => {
    mkdirSync(join(dir, 'a'))
    writeFileSync(join(dir, 'a', 'one'), 'x'.repeat(10))
    writeFileSync(join(dir, 'two'), 'x'.repeat(5))
    expect(await sizeOf(dir)).toBe(15)
    expect(await sizeOf(join(dir, 'missing'))).toBe(0)
  })
})

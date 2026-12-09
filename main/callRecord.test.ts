import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { callRecord, dayOf } from './callRecord'

type E = { at: number; tag: string; input: number }
const DAY = 86_400_000

describe('callRecord', () => {
  let dir = ''
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'callrec-'))
  })
  afterEach(() => {
    vi.useRealTimers()
    rmSync(dir, { recursive: true, force: true })
  })
  const make = (): ReturnType<typeof callRecord<E>> => callRecord<E>(() => dir, { key: (e) => e.tag, numbers: (e) => ({ input: e.input }), flushMs: 10_000 })

  it('appends a line per entry to the day it falls in, only when flushed', () => {
    const r = make()
    const now = Date.now()
    r.add({ at: now, tag: 'chat', input: 5 })
    expect(readdirSync(dir)).toEqual([])
    expect(r.since(now - 1000)).toHaveLength(1)
    r.flush()
    const lines = readFileSync(join(dir, `${dayOf(now)}.jsonl`), 'utf8').trim().split('\n')
    expect(lines.map((l) => JSON.parse(l))).toEqual([{ at: now, tag: 'chat', input: 5 }])
  })

  it('reads back several days, and lines another process appended', () => {
    const r = make()
    const now = Date.now()
    r.add({ at: now - 2 * DAY, tag: 'a', input: 1 })
    r.add({ at: now, tag: 'b', input: 2 })
    r.flush()
    expect(r.since(now - 3 * DAY).map((e) => e.tag)).toEqual(['a', 'b'])
    // another copy of the app writes to the same file
    writeFileSync(join(dir, `${dayOf(now)}.jsonl`), `${readFileSync(join(dir, `${dayOf(now)}.jsonl`), 'utf8')}${JSON.stringify({ at: now + 1, tag: 'c', input: 3 })}\n{"cut`)
    expect(r.since(now - 1000).map((e) => e.tag)).toEqual(['b', 'c'])
  })

  it('folds days past keepDays into totals and deletes their detail', () => {
    const now = Date.now()
    const old = now - 40 * DAY
    writeFileSync(join(dir, `${dayOf(old)}.jsonl`), [{ at: old, tag: 'chat', input: 4 }, { at: old + 1, tag: 'chat', input: 6 }, { at: old + 2, tag: 'check', input: 1 }].map((e) => JSON.stringify(e)).join('\n'))
    const r = make()
    r.add({ at: now, tag: 'chat', input: 1 })
    r.flush()
    expect(existsSync(join(dir, `${dayOf(old)}.jsonl`))).toBe(false)
    expect(r.totals()[dayOf(old)]).toEqual({ chat: { n: 2, input: 10 }, check: { n: 1, input: 1 } })
    expect(r.since(old - 1).map((e) => e.input)).toEqual([1])
  })
})

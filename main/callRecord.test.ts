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
  type R = { n: number; input: number }
  let made = 0
  const roll = (es: E[]): R => {
    made++
    return { n: es.length, input: es.reduce((n, e) => n + e.input, 0) }
  }
  const make = (version = 1): ReturnType<typeof callRecord<E, R>> => callRecord<E, R>(() => dir, { rollup: { version, make: roll }, flushMs: 10_000 })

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

  it('rolls each finished day up once, and again only when its file or the shape changed', () => {
    const now = Date.now()
    const day2 = dayOf(now - 2 * DAY)
    writeFileSync(join(dir, `${day2}.jsonl`), [{ at: now - 2 * DAY, tag: 'a', input: 4 }, { at: now - 2 * DAY + 1, tag: 'b', input: 6 }].map((e) => JSON.stringify(e)).join(String.fromCharCode(10)))
    made = 0
    const r = make()
    r.add({ at: now, tag: 'c', input: 1 })
    const all = r.rollups(dayOf(now - 3 * DAY))
    expect(all.map((x) => [x.day, x.r])).toEqual([
      [day2, { n: 2, input: 10 }],
      [dayOf(now), { n: 1, input: 1 }]
    ])
    expect(existsSync(join(dir, 'rollups', `${day2}.json`))).toBe(true)
    // a finished day is read from its rollup: today alone is summed again
    made = 0
    r.rollups(dayOf(now - 3 * DAY))
    expect(made).toBe(1)
    // a fresh process reads the kept rollup rather than the lines
    made = 0
    make().rollups(day2)
    expect(made).toBe(1)
    // another process appends a late line: that day is summed again
    writeFileSync(join(dir, `${day2}.jsonl`), `${readFileSync(join(dir, `${day2}.jsonl`), 'utf8')}
${JSON.stringify({ at: now - 2 * DAY + 2, tag: 'a', input: 5 })}
`)
    expect(r.rollups(day2)[0]!.r).toEqual({ n: 3, input: 15 })
    // a new shape sums the kept days again
    made = 0
    make(2).rollups(day2)
    expect(made).toBe(2)
  })

  it('deletes the detail of days past keepDays and keeps their rollup', () => {
    const now = Date.now()
    const old = now - 40 * DAY
    writeFileSync(join(dir, `${dayOf(old)}.jsonl`), [{ at: old, tag: 'chat', input: 4 }, { at: old + 1, tag: 'check', input: 6 }].map((e) => JSON.stringify(e)).join(String.fromCharCode(10)))
    const r = make()
    r.add({ at: now, tag: 'chat', input: 1 })
    r.flush()
    expect(existsSync(join(dir, `${dayOf(old)}.jsonl`))).toBe(false)
    expect(r.since(old - 1).map((e) => e.input)).toEqual([1])
    expect(make().rollups(dayOf(old))[0]).toEqual({ day: dayOf(old), r: { n: 2, input: 10 } })
  })

  it('keeps a day whose detail is gone when the shape changes, as it was', () => {
    const now = Date.now()
    const old = now - 40 * DAY
    writeFileSync(join(dir, `${dayOf(old)}.jsonl`), JSON.stringify({ at: old, tag: 'chat', input: 4 }))
    const r = make()
    r.add({ at: now, tag: 'chat', input: 1 })
    r.flush()
    expect(make(2).rollups(dayOf(old))[0]).toEqual({ day: dayOf(old), r: { n: 1, input: 4 } })
  })
})

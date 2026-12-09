import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { diskPerDay, measureDisk, snapshotOf } from './disk'
import { rollEvents } from './eventSummary'

const root = mkdtempSync(join(tmpdir(), 'plotter-disk-'))
const put = (path: string, bytes: number): void => {
  mkdirSync(join(root, path, '..'), { recursive: true })
  writeFileSync(join(root, path), Buffer.alloc(bytes))
}
put('chats/a.json', 300)
put('settings.json', 20)
put('models/m.onnx', 5000)
put('Cache/Cache_Data/x', 900)
put('Code Cache/js/y', 100)
put('Service Worker/CacheStorage/z', 400)
put('Service Worker/Database/d', 10)
put('Local Storage/leveldb/l', 50)
put('blob_storage/b', 5)
put('ko-3-0.bdic', 70)
put('Partitions/plotter-browser/Cache/c', 600)
put('Partitions/plotter-browser/Network/Cookies', 30)
put('dev-browser-session/Cache/c', 1000)
afterAll(() => rmSync(root, { recursive: true, force: true }))

const places = (profileDir: string) => ({ dataDir: root, profileDir, devProfileDir: join(root, 'dev-browser-session'), tools: [{ name: 'Speech model', dir: 'models' }], partitions: { 'plotter-browser': 'Browser pane' } })

describe('disk', () => {
  it('splits the data folder into work, caches, tools, site data and the other copy', async () => {
    const g = Object.fromEntries((await measureDisk(places(root))).map((x) => [x.kind, x]))
    expect(g['work']).toEqual({ kind: 'work', bytes: 320, items: [{ name: 'chats', bytes: 300 }, { name: 'settings.json', bytes: 20 }] })
    expect(g['caches']).toEqual({ kind: 'caches', bytes: 2000, items: [{ name: 'The window', bytes: 1400 }, { name: 'Browser pane', bytes: 600 }] })
    expect(g['tools']).toEqual({ kind: 'tools', bytes: 5070, items: [{ name: 'Speech model', bytes: 5000 }, { name: 'Spell-check', bytes: 70 }] })
    expect(g['site']).toEqual({ kind: 'site', bytes: 95, items: [{ name: 'The window', bytes: 65 }, { name: 'Browser pane', bytes: 30 }] })
    expect(g['other']).toEqual({ kind: 'other', bytes: 1000, items: [{ name: 'The test copy', bytes: 1000 }] })
  })
  it('from the dev copy, its own profile is the window and the desktop app’s is the other copy', async () => {
    const g = Object.fromEntries((await measureDisk(places(join(root, 'dev-browser-session')))).map((x) => [x.kind, x]))
    expect(g['caches']!.bytes).toBe(1000)
    expect(g['other']!.bytes).toBe(900 + 100 + 410 + 50 + 5 + 70 + 630)
    expect(g['work']!.bytes).toBe(320)
  })
  it('reads each day’s size from its last snapshot', () => {
    const r = rollEvents([
      ...snapshotOf([{ kind: 'work', bytes: 10, items: [] }, { kind: 'caches', bytes: 90, items: [] }]).map((e, i) => ({ at: i + 1, ...e })),
      { at: 9, kind: 'disk', name: 'caches', n: 40 }
    ])
    expect(diskPerDay([{ day: '2026-12-09', r }], ['2026-12-08', '2026-12-09'])).toEqual([
      { day: '2026-12-08', bytes: 0 },
      { day: '2026-12-09', bytes: 50 }
    ])
  })
})

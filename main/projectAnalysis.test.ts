import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { appFeaturesOf, budgetOf, dataPerDay, folderParts, recordsDir, recordsOf } from './projectAnalysis'
import { rollEvents } from './eventSummary'

describe('project analysis', () => {
  let dir = ''
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'projan-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("reads the app's record only where it keeps one", () => {
    expect(recordsOf(dir)).toBeNull()
    mkdirSync(recordsDir(dir), { recursive: true })
    expect(recordsOf(dir)).not.toBeNull()
  })

  it('ranks pages opened and features used, with when last', () => {
    const day = rollEvents([
      { at: 1, kind: 'open', name: 'notes' },
      { at: 2, kind: 'open', name: 'notes' },
      { at: 3, kind: 'open', name: 'settings' },
      { at: 4, kind: 'use', name: 'export' },
      { at: 5, kind: 'start', name: 'window', ms: 400 }
    ])
    expect(appFeaturesOf([{ r: day }])).toEqual({
      pages: [
        { name: 'notes', n: 2, lastAt: 2 },
        { name: 'settings', n: 1, lastAt: 3 }
      ],
      features: [{ name: 'export', n: 1, lastAt: 4 }]
    })
  })

  it("takes each day's last data size", () => {
    const day = rollEvents([
      { at: 1, kind: 'disk', name: 'data', n: 100 },
      { at: 2, kind: 'disk', name: 'data', n: 150 }
    ])
    expect(dataPerDay([{ day: '2026-12-08', r: day }], ['2026-12-07', '2026-12-08'])).toEqual([
      { day: '2026-12-07', bytes: 0 },
      { day: '2026-12-08', bytes: 150 }
    ])
  })

  it("reads the budget's figure", () => {
    expect(budgetOf('> x\nFirst screen: 533 kB of script in 18 files (budget 550 kB)\n')).toEqual({ kb: 533, budget: 550 })
    expect(budgetOf('npm ERR! missing script: budget')).toBeNull()
  })

  it('measures the folder by its top entries, marking what is rebuilt (outside git: the names .gitignore lists)', async () => {
    mkdirSync(join(dir, 'node_modules'))
    writeFileSync(join(dir, 'node_modules', 'big'), 'x'.repeat(300))
    mkdirSync(join(dir, 'src'))
    writeFileSync(join(dir, 'src', 'a.ts'), 'x'.repeat(40))
    writeFileSync(join(dir, '.gitignore'), 'node_modules\n*.log\n')
    expect(await folderParts(dir)).toEqual([
      { name: 'node_modules', bytes: 300, rebuildable: true },
      { name: 'src', bytes: 40, rebuildable: false },
      { name: '.gitignore', bytes: 19, rebuildable: false }
    ])
  })
})

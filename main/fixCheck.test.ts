import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { judgeFix } from './fixCheck'

/** A project whose npm scripts are small node one-liners (each prints, then exits with its code). */
function project(dir: string, scripts: Record<string, { say?: string; code?: number }>): void {
  const line = (s: { say?: string; code?: number }): string => `node -e "console.log('${s.say ?? ''}'); process.exit(${s.code ?? 0})"`
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'p', scripts: Object.fromEntries(Object.entries(scripts).map(([k, v]) => [k, line(v)])) }))
}

// each check starts npm, which takes seconds while the other test files run
describe('fix judge', { timeout: 60_000 }, () => {
  let dir = ''
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'fixcheck-'))
  })
  // npm may still hold the folder a moment after its script ends
  afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))

  it('fails on the first check that fails, with the end of what it printed', async () => {
    project(dir, { test: {}, typecheck: { say: 'src/a.ts(3,1): error TS2304', code: 2 }, deadcode: {} })
    const v = await judgeFix(dir, { kind: 'start' }, 300)
    expect(v.pass).toBe(false)
    expect(v.line).toContain('npm run typecheck failed')
    expect(v.line).toContain('error TS2304')
  })

  it('reads start code against the target', async () => {
    project(dir, { test: {}, budget: { say: 'First screen: 240 kB of script in 3 files (budget 250 kB)' } })
    expect(await judgeFix(dir, { kind: 'startCode' }, 200)).toMatchObject({ pass: false, after: 240 })
    expect(await judgeFix(dir, { kind: 'startCode' }, 250)).toMatchObject({ pass: true, after: 240 })
  })

  it('passes a figure that needs real use on its checks alone', async () => {
    project(dir, { test: {} })
    expect(await judgeFix(dir, { kind: 'slow', page: 'notes' }, 0)).toMatchObject({ pass: true, line: 'npm test pass' })
  })
})

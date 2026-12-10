import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { judgeFix, recordVerdict } from './fixCheck'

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

const git = (dir: string, ...args: string[]): void => void execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, stdio: 'ignore' })

describe('fix judge: declared checks and failures from before', { timeout: 120_000 }, () => {
  let dir = ''
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'fixcheck-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))
  const checks = (say: string[], code: number): void => {
    mkdirSync(join(dir, '.plotter'), { recursive: true })
    writeFileSync(join(dir, '.plotter', 'checks.json'), JSON.stringify({ test: ['node', '-e', `${say.map((s) => `console.log(${JSON.stringify(s)})`).join(';')};process.exit(${code})`] }))
  }

  it('runs the checks a project names in its checks file', async () => {
    checks(['all good'], 0)
    expect(await judgeFix(dir, { kind: 'recording' }, 1)).toMatchObject({ pass: true })
    checks(['FAIL the board solves'], 1)
    const v = await judgeFix(dir, { kind: 'recording' }, 1)
    expect(v).toMatchObject({ pass: false })
    expect(v.line).toContain('FAIL the board solves')
  })

  it('lets through a check that failed the same way before the fix, never a new failure', async () => {
    checks(['FAIL settles in 1.2s'], 1)
    git(dir, 'init', '-q')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'base')
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir }).toString().trim()
    checks(['FAIL settles in 0.9s'], 1)
    expect(await judgeFix(dir, { kind: 'recording' }, 1, { base })).toMatchObject({ pass: true, line: expect.stringContaining('failed before the fix too') })
    checks(['FAIL settles in 0.9s', 'FAIL the board solves'], 1)
    const v = await judgeFix(dir, { kind: 'recording' }, 1, { base })
    expect(v.pass).toBe(false)
    expect(v.line).toContain('FAIL the board solves')
    expect(v.line.split('failed:\n')[1]).toBe('FAIL the board solves')
  })

  it('says when a check cannot start', async () => {
    mkdirSync(join(dir, '.plotter'), { recursive: true })
    writeFileSync(join(dir, '.plotter', 'checks.json'), JSON.stringify({ test: ['no-such-program-here', '--x'] }))
    expect((await judgeFix(dir, { kind: 'recording' }, 1)).line).toContain('could not start')
  })
})

describe('what an app recorded when opened', () => {
  const at = 1796865414849
  it('passes events in the format Plotter reads', () => {
    const v = recordVerdict([JSON.stringify({ at, kind: 'open', name: 'board' }), JSON.stringify({ at, kind: 'start', name: 'paint', ms: 522 }), JSON.stringify({ at, kind: 'disk', name: 'data', n: 482264 }), ''])
    expect(v).toMatchObject({ pass: true, line: 'opened, it recorded 3 events (start-up 522 ms)' })
  })
  it('says what Plotter could not read', () => {
    const v = recordVerdict([JSON.stringify({ at: '2026-12-10T01:08:23Z', kind: 'start', name: 'first_screen', ms: 715 }), JSON.stringify({ at, kind: 'disk', name: 'user_data', n: 1 })])
    expect(v?.pass).toBe(false)
    expect(v?.line).toContain('Unix time in ms')
    expect(v?.line).toContain('not "first_screen"')
    expect(v?.line).toContain('disk "data"')
  })
  it('gives nothing when nothing was written', () => expect(recordVerdict(['', ' '])).toBeNull())
})

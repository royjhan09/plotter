import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { activityOf, appPanel, readLaunches, restartApp, startApp, stopApp, type Runners, type Thumb } from './appPanel'

const dirs: string[] = []
function folder(files: Record<string, string>): string {
  const d = mkdtempSync(join(tmpdir(), 'app-panel-'))
  dirs.push(d)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(d, name, '..'), { recursive: true })
    writeFileSync(join(d, name), text)
  }
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) {
    stopApp(d)
    rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  }
})

// an "Electron app" that node runs as `node .` (package.json main), kept alive until stopped
const ELECTRON_APP = { 'package.json': JSON.stringify({ main: 'main.cjs', devDependencies: { electron: '1' } }), 'main.cjs': 'setInterval(() => {}, 1000)' }
const runners: Runners = { godot: async () => null, electron: () => process.execPath }
const thumb: Thumb = (path, width) => `thumb:${width}:${path.slice(-5)}`

describe('the App panel', () => {
  it('reads the ways to start the builder listed, skipping broken ones and keeping at most twelve', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ name: `Way ${i}`, args: ['--x'] }))
    const d = folder({ '.plotter/launch.json': JSON.stringify([{ name: '' }, 7, { name: 'Battle', args: ['--battle=a', 3], note: 'Seeded' }, { name: 'Dev', command: 'npm run dev' }, ...many]) })
    const ways = readLaunches(d)
    expect(ways).toHaveLength(12)
    expect(ways[0]).toEqual({ id: '2', name: 'Battle', args: ['--battle=a'], note: 'Seeded' })
    expect(ways[1]).toEqual({ id: '3', name: 'Dev', args: [], command: 'npm run dev' })
    expect(readLaunches(folder({ '.plotter/launch.json': '{oops' }))).toEqual([])
  })

  it('starts an Electron app as a process it keeps: once only, stopped, and restarted the way it was started', async () => {
    const d = folder({ ...ELECTRON_APP, '.plotter/launch.json': JSON.stringify([{ name: 'Battle', args: ['--battle=a'] }]) })
    const seen: string[] = []
    expect(await startApp(d, runners, '0', (f) => seen.push(f))).toEqual({ how: 'started', what: 'Battle' })
    expect(await startApp(d, runners)).toEqual({ how: 'running', what: 'Battle' })
    const before = await appPanel(d, [], thumb)
    expect(before.kind).toBe('electron')
    expect(before.running?.launch).toBe('Battle')
    expect(await restartApp(d, runners)).toEqual({ how: 'started', what: 'Battle' })
    expect(stopApp(d)).toBe(true)
    expect(stopApp(d)).toBe(false)
    expect((await appPanel(d, [], thumb)).running).toBeNull()
    expect(seen.length).toBeGreaterThan(0)
  })

  it('sends a listed command to the terminal, and says why when a way or the folder is gone', async () => {
    const d = folder({ ...ELECTRON_APP, '.plotter/launch.json': JSON.stringify([{ name: 'Dev', command: 'npm run dev' }]) })
    expect(await startApp(d, runners, '0')).toEqual({ how: 'terminal', command: 'npm run dev' })
    expect((await startApp(d, runners, '5')).how).toBe('none')
    expect((await startApp(join(d, 'gone'), runners)).how).toBe('none')
  })

  it('shows its newest screenshots (the first as a cover), its credits, and no history outside git', async () => {
    const d = folder({ 'CREDITS.md': '# Credits', '.shots/notes.txt': '', ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`.shots/run/s${i}.png`, ''])) })
    const p = await appPanel(d, [{ name: 'Battle', state: 'done' }], thumb)
    expect(p.shotCount).toBe(7)
    expect(p.shots).toHaveLength(5)
    expect(p.shots[0]!.thumb.startsWith('thumb:640:')).toBe(true)
    expect(p.shots[1]!.thumb.startsWith('thumb:240:')).toBe(true)
    expect(p.shotDir).toBe(join(d, '.shots'))
    expect(p.credits).toBe(join(d, 'CREDITS.md'))
    expect(p.commits).toEqual([])
    expect(p.activity).toEqual(new Array(14).fill(0))
    expect(p.ready).toEqual([{ name: 'Battle', state: 'done' }])
    expect(p.kind).toBe('folder')
  })

  it('counts commits a day over two weeks, today last', () => {
    const now = new Date(2026, 11, 12, 15).getTime()
    const days = activityOf([now - 3600_000, now - 3600_000 * 2, now - 86_400_000, now - 20 * 86_400_000], now)
    expect(days).toHaveLength(14)
    expect(days[13]).toBe(2)
    expect(days[12]).toBe(1)
    expect(days.reduce((a, b) => a + b, 0)).toBe(3)
  })
})

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { AppLaunch, AppPanel, AppRun } from '../shared/api'
import { filesOf, howToRun } from './runApp'

/**
 * The App panel beside a chat: how the app built in a folder starts (Godot and Electron apps run here, as processes it
 * keeps so they can be stopped and started again; the rest as the window opens them), the ways to start it its builder
 * listed in .plotter/launch.json, what is ready, its last commits and its files. Read when the panel opens or the app
 * starts or stops: nothing runs while it sits open.
 */

export const LAUNCH_FILE = '.plotter/launch.json'
const LAUNCH_CAP = 12
const SHOT_DIRS = ['.shots', 'screenshots', 'tests/results']
const PICTURE = /\.(png|jpe?g|webp)$/i
const SHOWN_SHOTS = 5
const ACTIVITY_DAYS = 14
const DAY = 86_400_000

interface Running {
  child: ChildProcess
  since: number
  launch?: string
  launchId?: string
  /** settles when it has exited */
  ended: Promise<void>
}
const running = new Map<string, Running>()
const keyOf = (folder: string): string => resolve(folder).toLowerCase()

/** Where the app's own runners are: Godot from the tech stack, Electron from the project or this PC (null: none). */
export interface Runners {
  godot: () => Promise<string | null>
  electron: () => string | null
}

/** The ways to start it its builder listed (a mode, a test scene, flags), capped; a broken file lists none. */
export function readLaunches(folder: string): AppLaunch[] {
  try {
    const raw = JSON.parse(readFileSync(join(folder, LAUNCH_FILE), 'utf8')) as unknown
    if (!Array.isArray(raw)) return []
    const out: AppLaunch[] = []
    for (const [i, x] of raw.entries()) {
      if (!x || typeof x !== 'object') continue
      const o = x as Record<string, unknown>
      const name = typeof o['name'] === 'string' ? o['name'].trim() : ''
      if (!name) continue
      const args = Array.isArray(o['args']) ? o['args'].filter((a): a is string => typeof a === 'string') : []
      const command = typeof o['command'] === 'string' && o['command'].trim() ? o['command'].trim() : undefined
      const note = typeof o['note'] === 'string' && o['note'].trim() ? o['note'].trim() : undefined
      out.push({ id: String(i), name, args, ...(command ? { command } : {}), ...(note ? { note } : {}) })
      if (out.length >= LAUNCH_CAP) break
    }
    return out
  } catch {
    return []
  }
}

/** The project's own Electron, else the one given (this PC's, while Plotter itself runs from source). */
function electronOf(folder: string, runners: Runners): string | null {
  const own = join(folder, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron')
  return existsSync(own) ? own : runners.electron()
}

/** This PC's environment without Plotter's own Electron and dev settings, so the app starts as it would on its own. */
function ownEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ELECTRON_|PLOTTER_|VITE_)/i.test(k)))
}

/** Ends a process and all it started, even if Plotter exits the next moment. */
function endTree(child: ChildProcess): void {
  if (!child.pid) return
  if (process.platform === 'win32') spawn('taskkill', ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore', windowsHide: true })
  else child.kill()
}

/**
 * Starts the app built in a folder, or one of its listed ways (launch: its id). A Godot or Electron app starts here and
 * is kept; one already running is said to be (the panel offers Restart); a web app's command goes to the terminal, a
 * plain page to the browser pane, anything else opens its folder.
 */
export async function startApp(folder: string, runners: Runners, launch?: string, changed?: (folder: string) => void): Promise<AppRun> {
  if (!existsSync(folder)) return { how: 'none', why: 'Its folder is not there any more.' }
  const key = keyOf(folder)
  if (running.has(key)) return { how: 'running', what: running.get(key)!.launch ?? 'The app' }
  const way = launch !== undefined ? readLaunches(folder).find((l) => l.id === launch) : undefined
  if (launch !== undefined && !way) return { how: 'none', why: 'That way to start it is no longer listed.' }
  if (way?.command) return { how: 'terminal', command: way.command }
  const plan = howToRun(filesOf(folder))
  let exe: string | null = null
  let args: string[] = []
  if (plan.how === 'godot') {
    exe = await runners.godot()
    if (!exe) return { how: 'none', why: 'Godot is not on this PC: set it up from the project’s tech stack.' }
    args = ['--path', folder]
  } else if (plan.how === 'electron') {
    exe = electronOf(folder, runners)
    if (!exe) return { how: 'terminal', command: `npx electron .${way?.args.length ? ` ${way.args.map((a) => JSON.stringify(a)).join(' ')}` : ''}` }
    args = ['.']
  } else return plan
  const child = spawn(exe, [...args, ...(way?.args ?? [])], { cwd: folder, env: ownEnv(), detached: true, stdio: 'ignore', windowsHide: false })
  child.unref()
  const ended = new Promise<void>((done) => (child.once('exit', () => done()), child.once('error', () => done())))
  const run: Running = { child, since: Date.now(), ended, ...(way ? { launch: way.name, launchId: way.id } : {}) }
  running.set(key, run)
  // only this run's end clears it: a restart's old process ending later never clears the new one
  void ended.then(() => {
    if (running.get(key) !== run) return
    running.delete(key)
    changed?.(folder)
  })
  changed?.(folder)
  return { how: 'started', what: way?.name ?? (plan.how === 'godot' ? 'Godot' : 'The app') }
}

/** Stops the app Plotter started in a folder (false: none was running). */
export function stopApp(folder: string, changed?: (folder: string) => void): boolean {
  const key = keyOf(folder)
  const run = running.get(key)
  if (!run) return false
  running.delete(key)
  endTree(run.child)
  changed?.(folder)
  return true
}

/** Stops the app and starts it again the same way once the old one has gone (an app that allows one copy would quit). */
export async function restartApp(folder: string, runners: Runners, changed?: (folder: string) => void): Promise<AppRun> {
  const run = running.get(keyOf(folder))
  const launch = run?.launchId
  if (run) {
    stopApp(folder)
    await Promise.race([run.ended, new Promise((r) => setTimeout(r, 4000))])
  }
  return startApp(folder, runners, launch, changed)
}

/** A picture made small for the panel (a data URL; null: not a picture it can read). */
export type Thumb = (path: string, width: number) => string | null

/** Its screenshots, newest first, and the first folder that holds them. */
function findShots(folder: string): { found: { path: string; at: number }[]; shotDir: string | null } {
  const found: { path: string; at: number }[] = []
  let shotDir: string | null = null
  const walk = (dir: string, depth: number): void => {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      return
    }
    for (const n of names.slice(0, 2000)) {
      const p = join(dir, n)
      try {
        const st = statSync(p)
        if (st.isDirectory()) {
          if (depth > 0) walk(p, depth - 1)
        } else if (PICTURE.test(n)) found.push({ path: p, at: st.mtimeMs })
      } catch {
        // gone while read
      }
    }
  }
  for (const d of SHOT_DIRS) {
    const dir = join(folder, d)
    if (!existsSync(dir)) continue
    shotDir ??= dir
    walk(dir, 2)
  }
  found.sort((a, b) => b.at - a.at)
  return { found, shotDir }
}

/** The newest screenshot of the app built in a folder, small, as a card's cover (null: none). */
export function coverOf(folder: string, thumb: Thumb): string | null {
  for (const f of findShots(folder).found.slice(0, 3)) {
    const t = thumb(f.path, 400)
    if (t) return t
  }
  return null
}

/** Its screenshots, newest first: where they are, how many, and the newest few as thumbnails (the first larger, as a cover). */
function shotsOf(folder: string, thumb: Thumb): Pick<AppPanel, 'shots' | 'shotCount' | 'shotDir'> {
  const { found, shotDir } = findShots(folder)
  const shots = found
    .slice(0, SHOWN_SHOTS)
    .map((f, i) => ({ path: f.path, at: f.at, thumb: thumb(f.path, i === 0 ? 640 : 240) }))
    .filter((f): f is AppPanel['shots'][number] => !!f.thumb)
  return { shots, shotCount: found.length, shotDir }
}

/** Runs git in the folder (null: not a repository, or git failed). */
function git(folder: string, args: string[]): Promise<string | null> {
  return new Promise((done) => execFile('git', ['-C', folder, ...args], { timeout: 4000, windowsHide: true }, (err, out) => done(err ? null : out)))
}

/** Commits per day over the last two weeks, oldest day first (today last). */
export function activityOf(times: number[], now = Date.now()): number[] {
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const start = today.getTime() - (ACTIVITY_DAYS - 1) * DAY
  const days = new Array<number>(ACTIVITY_DAYS).fill(0)
  for (const t of times) {
    const i = Math.floor((t - start) / DAY)
    if (i >= 0 && i < ACTIVITY_DAYS) days[i]!++
  }
  return days
}

/** The last few commits, newest first, and how many a day over two weeks (none where it is not a repository). */
async function historyOf(folder: string): Promise<Pick<AppPanel, 'commits' | 'activity'>> {
  const [log, times] = await Promise.all([git(folder, ['log', '-5', '--format=%h%x1f%s%x1f%ct']), git(folder, ['log', `--since=${ACTIVITY_DAYS} days ago`, '--format=%ct'])])
  const commits = (log ?? '')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [hash = '', subject = '', at = '0'] = l.split('\x1f')
      return { hash, subject, at: Number(at) * 1000 }
    })
  return { commits, activity: activityOf((times ?? '').split('\n').filter(Boolean).map((t) => Number(t) * 1000)) }
}

const KIND_NAMES: Record<AppPanel['kind'], string> = { godot: 'Godot', electron: 'Electron', terminal: 'Script', page: 'Page', folder: 'Folder' }

/** What the panel shows for a folder: how it starts and whether it runs, its listed ways, what is ready, its screenshots and history, files. */
export async function appPanel(folder: string, ready: AppPanel['ready'], thumb: Thumb): Promise<AppPanel> {
  const plan = howToRun(filesOf(folder))
  const run = running.get(keyOf(folder))
  return {
    folder,
    kind: plan.how,
    kindName: plan.how === 'terminal' ? plan.command : KIND_NAMES[plan.how],
    running: run ? { since: run.since, ...(run.launch ? { launch: run.launch } : {}) } : null,
    launches: readLaunches(folder),
    ready,
    ...shotsOf(folder, thumb),
    ...(await historyOf(folder)),
    credits: existsSync(join(folder, 'CREDITS.md')) ? join(folder, 'CREDITS.md') : null
  }
}

// `npm start` (and the desktop shortcut): the app as a built app, not the dev server. Builds first only when
// the code changed since the last build (about 3 s), showing scripts/splash.cjs meanwhile so the click is answered at
// once (the app closes it: SPLASH_PID), then starts Electron on the build and exits. The folders the build reads come
// from package.json "checks.sources" (a part of the desktop starter as it is).
// The dev server (`npm run dev`) runs React's development build, unbundled, and restarts whenever a main-process
// file changes; the built app is minified and stays put while its code is being edited.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, appendFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const stamp = join(root, 'out', '.built')
const log = join(root, 'out', 'start.log')
const SOURCES = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).checks?.sources ?? ['main', 'preload', 'renderer', 'shared']
const FILES = ['package.json', 'package-lock.json', 'electron.vite.config.ts']
const SKIP = new Set(['node_modules', '.git', 'out'])

/** The newest change among the files the build reads. */
function newest() {
  let t = 0
  const walk = (dir) => {
    let names
    try {
      names = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of names) {
      if (SKIP.has(e.name)) continue
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else t = Math.max(t, statSync(p).mtimeMs)
    }
  }
  for (const d of SOURCES) walk(join(root, d))
  for (const f of FILES) if (existsSync(join(root, f))) t = Math.max(t, statSync(join(root, f)).mtimeMs)
  return t
}

const built = existsSync(stamp) && existsSync(join(root, 'out', 'main', 'index.js')) ? statSync(stamp).mtimeMs : 0
/** A dev server (npm run dev, a browser dev mode) builds into the same out/main and out/preload: a file there written
 *  after the last build is its development build (unminified), never started as the app. */
const overwritten = ['main', 'preload'].some((d) => {
  let names = []
  try {
    names = readdirSync(join(root, 'out', d))
  } catch {
    return false
  }
  return names.some((n) => statSync(join(root, 'out', d, n)).mtimeMs > built + 2000)
})
const electron = createRequire(import.meta.url)('electron')
let splash
if (overwritten || newest() > built) {
  // the build takes seconds: a small window with the app's icon shows meanwhile (the app closes it once it is ready)
  if (existsSync(join(root, 'scripts', 'splash.cjs'))) {
    splash = spawn(electron, [join(root, 'scripts', 'splash.cjs')], { cwd: root, detached: true, stdio: 'ignore', windowsHide: false })
    splash.unref()
  }
  const started = Date.now()
  const r = spawnSync('npx electron-vite build', { cwd: root, shell: true, windowsHide: true, encoding: 'utf8' })
  if (r.status === 0) writeFileSync(stamp, new Date().toISOString())
  else {
    // a broken build: the last good one starts (if there is one), and why is kept here
    appendFileSync(log, `${new Date().toISOString()} build failed\n${(r.stdout ?? '').slice(-4000)}\n${(r.stderr ?? '').slice(-4000)}\n`)
    if (!built) {
      if (splash?.pid) process.kill(splash.pid)
      process.exit(1)
    }
  }
  if (r.status === 0) appendFileSync(log, `${new Date().toISOString()} built in ${Date.now() - started} ms\n`)
}

const env = { ...process.env }
delete env['ELECTRON_RENDERER_URL']
delete env['ELECTRON_RUN_AS_NODE']
delete env['SPLASH_PID']
if (splash?.pid) env['SPLASH_PID'] = String(splash.pid)
spawn(electron, ['.'], { cwd: root, env, detached: true, stdio: 'ignore', windowsHide: false }).unref()

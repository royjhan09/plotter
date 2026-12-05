// The first screen's script, measured from a real build and held to a budget (the performance kit's start code):
// a page that should load when it is opened but sits on the first screen shows up here as soon as it happens.
//   npm run budget            build into a scratch folder, add up what the first screen loads, fail over the budget
//   npm run budget -- --why   the same, and what fills each piece (source by source, from a source-map build)
// Settings, in package.json "checks": startBudgetKb (default 600), build (a command with {out}), renderer (the
// folder of the built index.html inside {out}), startChunks (chunks the entry imports on its own at start, e.g. App).
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The script files the first screen loads: the page's own scripts and preloads, what they import (static
 *  imports, in minified form too), and the named chunks the entry loads by itself at start. */
export function firstScreen(dir, startChunks = []) {
  const html = readFileSync(join(dir, 'index.html'), 'utf8')
  const entries = [...html.matchAll(/<(?:script[^>]*\bsrc|link[^>]*\brel="modulepreload"[^>]*\bhref)="\.?\/?([^"]+\.js)"/g)].map((m) => m[1])
  const assets = (f) => join(dir, f)
  const seen = new Set()
  const walk = (f) => {
    if (seen.has(f) || !existsSync(assets(f))) return
    seen.add(f)
    const base = f.slice(0, f.lastIndexOf('/') + 1)
    for (const m of readFileSync(assets(f), 'utf8').matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) walk(base + m[1])
  }
  entries.forEach(walk)
  const folder = entries[0] ? entries[0].slice(0, entries[0].lastIndexOf('/') + 1) : 'assets/'
  const names = existsSync(assets(folder)) ? readdirSync(assets(folder)) : []
  for (const c of startChunks) {
    const f = names.find((n) => new RegExp(`^${c}-[\\w-]+\\.js$`).test(n))
    if (f) walk(folder + f)
  }
  return [...seen].map((f) => ({ file: f, bytes: statSync(assets(f)).size })).sort((a, b) => b.bytes - a.bytes)
}

/** How many bytes of a built chunk each source file made, from its source map. */
export function bytesBySource(js) {
  const map = JSON.parse(readFileSync(`${js}.map`, 'utf8'))
  const lines = readFileSync(js, 'utf8').split('\n')
  const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const vlq = (s) => {
    const out = []
    let v = 0
    let shift = 0
    for (const ch of s) {
      let d = B.indexOf(ch)
      const more = d & 32
      d &= 31
      v += d << shift
      if (more) shift += 5
      else {
        out.push(v & 1 ? -(v >> 1) : v >> 1)
        v = 0
        shift = 0
      }
    }
    return out
  }
  const by = new Map()
  let src = 0
  map.mappings.split(';').forEach((line, li) => {
    const segs = line.split(',').filter(Boolean).map(vlq)
    let col = 0
    segs.forEach((s, i) => {
      col += s[0]
      if (s.length < 2) return
      src += s[1]
      const end = i + 1 < segs.length ? col + segs[i + 1][0] : (lines[li] ?? '').length
      const name = relative(process.cwd(), resolve(dirname(js), String(map.sources[src] ?? '?'))).replace(/\\/g, '/').replace(/^.*node_modules\//, 'node_modules/')
      by.set(name, (by.get(name) ?? 0) + end - col)
    })
  })
  return [...by].sort((a, b) => b[1] - a[1])
}

const kb = (n) => `${(n / 1000).toFixed(0)} kB`

function main() {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  const cfg = pkg.checks ?? {}
  const why = process.argv.includes('--why')
  const limit = (cfg.startBudgetKb ?? 600) * 1000
  const out = join(tmpdir(), `${pkg.name ?? 'app'}-start-budget`)
  rmSync(out, { recursive: true, force: true })
  const cmd = (cfg.build ?? 'npx electron-vite build --outDir "{out}"').replace('{out}', out) + (why ? ' --sourcemap' : '')
  const built = spawnSync(cmd, { shell: true, encoding: 'utf8', windowsHide: true })
  if (built.status !== 0) {
    console.error(`The build failed:\n${(built.stdout ?? '').slice(-3000)}${(built.stderr ?? '').slice(-3000)}`)
    process.exit(1)
  }
  const dir = join(out, cfg.renderer ?? 'renderer')
  const files = firstScreen(dir, cfg.startChunks ?? [])
  const total = files.reduce((n, f) => n + f.bytes, 0)
  console.log(`First screen: ${kb(total)} of script in ${files.length} files (budget ${kb(limit)})`)
  for (const f of files.slice(0, 12)) {
    console.log(`  ${kb(f.bytes).padStart(7)}  ${f.file}`)
    if (why && existsSync(join(dir, `${f.file}.map`))) for (const [s, n] of bytesBySource(join(dir, f.file)).slice(0, 8)) console.log(`           ${kb(n).padStart(7)}  ${s}`)
  }
  if (total > limit) {
    console.error(`Over budget by ${kb(total - limit)}: load a page, panel or heavy library when it is first opened (run with --why to see what fills each piece).`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()

// Finds what a change left behind, so it is deleted rather than kept (CLAUDE.md: Retire, don't keep):
//   1. unused locals, imports and functions (TypeScript's own check)
//   2. exports nothing uses (only their own declaration names them)
//   3. classes in plotter.css that no code uses (whole rules can go: see --fix)
// Run: npm run deadcode           (report)
//      npm run deadcode -- --fix  (also removes CSS rules made only of unused classes, and animations nothing uses)
// Names that are made at run time (KaTeX's katex-*, `stage-${n}`-style classes) are left out.
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import postcss from 'postcss'

const fix = process.argv.includes('--fix')
const read = (f) => readFileSync(f, 'utf8')
const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'out') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}
const dirs = ['renderer/src', 'main', 'shared', 'preload', 'private/main', 'private/renderer', 'private-stub'].filter((d) => {
  try {
    return statSync(d).isDirectory()
  } catch {
    return false
  }
})
const files = dirs.flatMap((d) => walk(d))
const code = files.map(read).join('\n') + read('renderer/index.html')

console.log('1. Unused locals and imports')
for (const p of ['tsconfig.node.json', 'tsconfig.web.json']) {
  try {
    execSync(`npx tsc --noEmit -p ${p} --noUnusedLocals`, { stdio: 'pipe' })
  } catch (e) {
    process.stdout.write(
      String(e.stdout)
        .split('\n')
        .filter((l) => /TS6133|TS6192|TS6196|TS6198/.test(l))
        .map((l) => `   ${l}\n`)
        .join('')
    )
  }
}

console.log('2. Exports nothing uses')
// (the kits' seed files hold example code inside their text: not real exports)
for (const f of files.filter((x) => !x.startsWith('private-stub') && !/plotter(Perf|Kit)\.ts$/.test(x))) {
  for (const m of read(f).matchAll(/^export (?:async )?(?:function|const|let|class) (\w+)/gm)) {
    const uses = code.match(new RegExp(`\\b${m[1]}\\b`, 'g'))?.length ?? 0
    if (uses <= 1) console.log(`   ${f}: ${m[1]}`)
  }
}

console.log('3. Classes in plotter.css no code uses')
const cssPath = 'renderer/src/plotter.css'
const root = postcss.parse(read(cssPath))
const made = (c) => /^katex/.test(c) || (c.includes('-') && new RegExp(`${c.slice(0, c.lastIndexOf('-') + 1).replace(/[-]/g, '\\-')}\\$\\{`).test(code))
const classes = new Set()
root.walkRules((r) => {
  if (r.parent?.type === 'atrule' && /keyframes/.test(r.parent.name)) return
  for (const c of r.selector.match(/\.(-?[a-zA-Z_][\w-]*)/g) ?? []) classes.add(c.slice(1))
})
const dead = [...classes].filter((c) => !new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(code) && !made(c)).sort()
console.log(dead.length ? `   ${dead.join(' ')}` : '   none')
if (fix && dead.length) {
  const gone = new Set(dead)
  let rules = 0
  root.walkRules((r) => {
    if (r.parent?.type === 'atrule' && /keyframes/.test(r.parent.name)) return
    const keep = r.selectors.filter((s) => !(s.match(/\.(-?[a-zA-Z_][\w-]*)/g) ?? []).some((c) => gone.has(c.slice(1))))
    if (keep.length === r.selectors.length) return
    if (keep.length) r.selectors = keep
    else (r.remove(), rules++)
  })
  root.walkAtRules((a) => a.nodes && a.nodes.length === 0 && a.remove())
  const text = root.toString()
  root.walkAtRules(/keyframes$/, (a) => {
    const name = a.params.trim()
    if (text.split(name).length - 1 <= 1 && !code.includes(name)) a.remove()
  })
  writeFileSync(cssPath, root.toString())
  console.log(`   removed ${rules} rules`)
}

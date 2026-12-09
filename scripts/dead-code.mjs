// Finds what a change left behind, so it is deleted rather than kept (CLAUDE.md: Retire, don't keep):
//   1. unused locals, imports and functions (TypeScript's own check)
//   2. exports nothing uses (only their own declaration names them)
//   3. classes in the app's stylesheet that no code uses (whole rules can go: see --fix)
// Run: npm run deadcode           (report; exits with 1 when it finds anything, so it can hold back a commit)
//      npm run deadcode -- --fix  (also removes CSS rules made only of unused classes, and animations nothing uses)
// Where to look comes from package.json "checks": code (folders, or single files such as vite.config.ts), tsconfigs, css, html, notExports (paths whose
// exports are not real: stand-ins, seed text) and madeClasses (class names made at run time, as patterns);
// `stage-${n}`-style classes are left out by themselves. A part of the desktop starter as it is.
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const fix = process.argv.includes('--fix')
const read = (f) => readFileSync(f, 'utf8')
const cfg = JSON.parse(read('package.json')).checks ?? {}
let found = 0
const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'out') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}
const kindOf = (p) => {
  try {
    return statSync(p).isDirectory() ? 'dir' : 'file'
  } catch {
    return null
  }
}
const files = (cfg.code ?? ['renderer/src', 'main', 'shared', 'preload']).flatMap((p) => (kindOf(p) === 'dir' ? walk(p) : kindOf(p) === 'file' ? [p] : []))
const code = files.map(read).join('\n') + (cfg.html ? read(cfg.html) : '')

console.log('1. Unused locals and imports')
for (const p of cfg.tsconfigs ?? ['tsconfig.json']) {
  try {
    execSync(`npx tsc --noEmit -p ${p} --noUnusedLocals`, { stdio: 'pipe' })
  } catch (e) {
    const unused = String(e.stdout)
      .split('\n')
      .filter((l) => /TS6133|TS6192|TS6196|TS6198/.test(l))
    found += unused.length
    process.stdout.write(unused.map((l) => `   ${l}\n`).join(''))
  }
}

console.log('2. Exports nothing uses')
const notExports = cfg.notExports ?? []
for (const f of files.filter((x) => !notExports.some((n) => x.replace(/\\/g, '/').includes(n)))) {
  for (const m of read(f).matchAll(/^export (?:async )?(?:function|const|let|class) (\w+)/gm)) {
    const uses = code.match(new RegExp(`\\b${m[1]}\\b`, 'g'))?.length ?? 0
    if (uses <= 1) {
      found++
      console.log(`   ${f}: ${m[1]}`)
    }
  }
}

if (cfg.css) {
  const cssPath = cfg.css
  console.log(`3. Classes in ${cssPath} no code uses`)
  const { default: postcss } = await import('postcss')
  const root = postcss.parse(read(cssPath))
  const madeRes = (cfg.madeClasses ?? []).map((r) => new RegExp(r))
  const made = (c) => madeRes.some((r) => r.test(c)) || (c.includes('-') && new RegExp(`${c.slice(0, c.lastIndexOf('-') + 1).replace(/[-]/g, '\\-')}\\$\\{`).test(code))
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
  } else found += dead.length
}

process.exit(found ? 1 : 0)

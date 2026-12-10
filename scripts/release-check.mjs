// Release checks a program can make, so what could cost money or break the law is found before people get the app:
//   secrets     keys and tokens in what ships and in the repository (a tracked .env too)
//   paid-hosts  a paid API (an AI, sound, 3D) called from code that ships to users: its key ships with it, and anyone
//               can use it on your bill; such calls belong in a server you run, which limits each user
//   privacy     a privacy page and terms, where the app keeps accounts or is open to anyone
//   audit       dependencies with high or critical advisories (npm audit; needs the network)
// Run: npm run release-check                  (report; exits with 1 when something fails)
//      npm run release-check -- --json        (results as JSON, for Plotter)
//      --only secrets,paid-hosts              (some of them)   --since <print>   (nothing read again when unchanged)
// Where to look comes from package.json "checks": ships (folders that reach users: sources and build output),
// server (folders that run only on a server you run) and release (the checks a plain run makes: all by default; an app
// for yourself leaves out privacy). A part of the starters as it is.
import { execFileSync, execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const CHECKS = ['secrets', 'paid-hosts', 'privacy', 'audit']

/** Keys in a known shape: OpenAI and Anthropic, Stripe, GitHub, Slack, AWS, Google, GitLab, Hugging Face. */
const KEY = /(?<![\w-])(sk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}|[sr]k_(?:live|test)_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|xox[abposr]-[A-Za-z0-9-]{16,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|glpat-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{30,})(?![\w-])/g
/** Paid APIs whose key must stay on a server, and the packages that call them. */
const PAID_HOSTS = ['api.openai.com', 'api.anthropic.com', 'generativelanguage.googleapis.com', 'api.elevenlabs.io', 'api.pixellab.ai', 'api.meshy.ai', 'api.replicate.com', 'api.stability.ai', 'api.mistral.ai', 'api.groq.com', 'openrouter.ai/api', 'api.deepseek.com', 'api.together.xyz']
const PAID_PACKAGES = ['openai', '@anthropic-ai/sdk', '@google/generative-ai', '@google/genai', 'elevenlabs', 'replicate', 'groq-sdk', '@mistralai/mistralai']
const TEXT = /\.(m?[jt]sx?|cjs|json|html?|css|md|mdx|txt|ya?ml|toml|env|ini|cfg|gd|cs|py|go|rs|java|kt|swift|vue|svelte|map)$/i
const CODE = /\.(m?[jt]sx?|cjs|html?|gd|cs|py|vue|svelte)$/i
const SKIP = new Set(['node_modules', '.git', '.plotter', '.claude', 'coverage'])
const MAX_BYTES = 2_000_000
/** Tests (made-up keys to test with) and this check itself (the hosts it looks for) are not the app. */
const NOT_APP = /\.(test|spec)\.|(^|\/)(__fixtures__|fixtures)\/|(^|\/)release-check\.m?js$/

/** The keys in a text, shown cut short so the report never repeats one. */
export const findKeys = (text) => [...new Set([...text.matchAll(KEY)].map((m) => `${m[1].slice(0, 6)}…`))]

/** The paid APIs a piece of code calls, by their address or their package. */
export function findPaidCalls(text) {
  const hosts = PAID_HOSTS.filter((h) => text.includes(h))
  const pkgs = PAID_PACKAGES.filter((p) => new RegExp(`(from\\s+|require\\(\\s*|import\\(\\s*)['"]${p.replace(/[/@.-]/g, '\\$&')}['"]`).test(text))
  return [...hosts, ...pkgs]
}

function walk(dir, root, out) {
  let names
  try {
    names = readdirSync(dir)
  } catch {
    return out
  }
  for (const name of names) {
    if (SKIP.has(name)) continue
    const p = join(dir, name)
    let st
    try {
      st = statSync(p)
    } catch {
      continue
    }
    if (st.isDirectory()) walk(p, root, out)
    else if (st.size <= MAX_BYTES) out.push({ path: relative(root, p).split(sep).join('/'), size: st.size, at: Math.round(st.mtimeMs) })
  }
  return out
}

/** The files a check reads: what ships (its folders, else the whole project) and, for secrets, what git tracks too. */
export function filesOf(root, cfg = {}) {
  const ships = (cfg.ships ?? []).filter((d) => existsSync(join(root, d)))
  const shipped = ships.length ? ships.flatMap((d) => walk(join(root, d), root, [])) : walk(root, root, [])
  let tracked = []
  try {
    tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/).filter(Boolean)
  } catch {
    /* not a git repository */
  }
  const seen = new Set(shipped.map((f) => f.path))
  const more = tracked.filter((p) => !seen.has(p) && !p.split('/').some((x) => SKIP.has(x))).flatMap((p) => {
    try {
      const st = statSync(join(root, p))
      return st.size <= MAX_BYTES ? [{ path: p, size: st.size, at: Math.round(st.mtimeMs) }] : []
    } catch {
      return []
    }
  })
  return { shipped, tracked: [...shipped, ...more], gitTracked: new Set(tracked) }
}

/** What the checks read, as one short print: the same print means nothing changed since. */
export const printOf = (files, extra = '') =>
  createHash('sha1')
    .update(files.map((f) => `${f.path}:${f.size}:${f.at}`).sort().join('\n') + extra)
    .digest('hex')
    .slice(0, 16)

const server = (cfg) => (cfg.server ?? ['server', 'functions', 'worker', 'workers', 'api', 'supabase']).map((d) => d.replace(/\/$/, ''))
const inServer = (path, cfg) => server(cfg).some((d) => path === d || path.startsWith(`${d}/`))
const read = (root, f) => readFileSync(join(root, f.path), 'utf8')

/** Runs the checks on a folder: each passes, fails with what it found, or is unknown (it could not run). */
export function runChecks(root, { cfg = {}, only = CHECKS, since } = {}) {
  root = resolve(root)
  const files = filesOf(root, cfg)
  const lock = ['package-lock.json'].map((f) => (existsSync(join(root, f)) ? statSync(join(root, f)).mtimeMs : 0)).join()
  const print = printOf(files.tracked, `${only.join()}|${lock}`)
  if (since && since === print) return { print, same: true, results: [] }
  const results = []
  if (only.includes('secrets')) {
    const found = []
    for (const f of files.tracked.filter((x) => (TEXT.test(x.path) || /(^|\/)\.env(\.|$)/.test(x.path)) && !NOT_APP.test(x.path))) {
      const keys = findKeys(read(root, f))
      if (keys.length) found.push(`${f.path} (${keys.join(', ')})`)
      else if (/(^|\/)\.env(\.[\w-]+)?$/.test(f.path) && !/\.example$|\.sample$/.test(f.path) && files.gitTracked.has(f.path)) found.push(`${f.path} (an env file in git)`)
    }
    results.push(found.length ? { id: 'secrets', state: 'fail', said: `Keys or tokens in ${found.length} file${found.length === 1 ? '' : 's'}`, where: found.slice(0, 20) } : { id: 'secrets', state: 'pass', said: `No keys in ${files.tracked.length} files` })
  }
  if (only.includes('paid-hosts')) {
    const found = []
    for (const f of files.shipped.filter((x) => CODE.test(x.path) && !inServer(x.path, cfg) && !NOT_APP.test(x.path))) {
      const calls = findPaidCalls(read(root, f))
      if (calls.length) found.push(`${f.path} (${calls.join(', ')})`)
    }
    results.push(found.length ? { id: 'paid-hosts', state: 'fail', said: `A paid API is called from code that ships, in ${found.length} file${found.length === 1 ? '' : 's'}`, where: found.slice(0, 20) } : { id: 'paid-hosts', state: 'pass', said: 'No paid API is called from code that ships' })
  }
  if (only.includes('privacy')) {
    const names = files.tracked.map((f) => f.path.toLowerCase()).filter((p) => /\.(html?|mdx?|[jt]sx?|vue|svelte)$/.test(p))
    const privacy = names.find((p) => /privacy/.test(p))
    const terms = names.find((p) => /terms|tos\b|eula/.test(p))
    const missing = [privacy ? '' : 'privacy page', terms ? '' : 'terms'].filter(Boolean)
    results.push(missing.length ? { id: 'privacy', state: 'fail', said: `No ${missing.join(' or ')} found` } : { id: 'privacy', state: 'pass', said: `${privacy} and ${terms}` })
  }
  if (only.includes('audit')) results.push(audit(root))
  return { print, results }
}

/** npm audit, counting only what ships (high and critical); unknown without a lock file or the network. */
function audit(root) {
  if (!existsSync(join(root, 'package-lock.json'))) return { id: 'audit', state: 'unknown', said: 'No package-lock.json to audit' }
  let out = ''
  try {
    // one command line (npm is a script on Windows, and arguments passed beside a shell are not escaped)
    out = execSync('npm audit --omit=dev --json', { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120_000 })
  } catch (e) {
    // npm audit exits with 1 when it finds anything: its report is still in what it printed
    out = String(e?.stdout ?? '')
  }
  try {
    const v = JSON.parse(out).metadata?.vulnerabilities ?? {}
    const bad = (v.high ?? 0) + (v.critical ?? 0)
    return bad ? { id: 'audit', state: 'fail', said: `${v.critical ?? 0} critical and ${v.high ?? 0} high advisories in dependencies that ship (npm audit fix)` } : { id: 'audit', state: 'pass', said: 'No high or critical advisories' }
  } catch {
    return { id: 'audit', state: 'unknown', said: 'npm audit gave no report (offline?)' }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = (name) => {
    const i = process.argv.indexOf(name)
    return i > 0 ? process.argv[i + 1] : undefined
  }
  const root = arg('--root') ?? process.cwd()
  let cfg = {}
  try {
    cfg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).checks ?? {}
  } catch {
    /* a project not run by npm: the whole folder ships */
  }
  const only = (arg('--only')?.split(',') ?? cfg.release ?? CHECKS).filter((c) => CHECKS.includes(c))
  const r = runChecks(root, { cfg, only, since: arg('--since') })
  if (process.argv.includes('--json')) console.log(JSON.stringify(r))
  else for (const x of r.results) console.log(`${x.state === 'pass' ? 'ok  ' : x.state === 'fail' ? 'FAIL' : '?   '} ${x.id}: ${x.said}${x.where ? `\n       ${x.where.join('\n       ')}` : ''}`)
  if (r.results.some((x) => x.state === 'fail')) process.exitCode = 1
}

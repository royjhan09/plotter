import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { writeAtomic } from './files'

/**
 * What a project holds that others made (pictures, sounds, music), each with its licence and where it came from
 * (.plotter/assets.json), and the CREDITS.md written from it; and the stand-ins its builders still need
 * (.plotter/asset-needs/<who>.json), crossed off as files are recorded. No Electron: a project folder and files only.
 */

export interface AssetRecord {
  /** inside the project, with forward slashes */
  path: string
  license: string
  /** the library asset it was copied from */
  id?: string
  /** the page it came from */
  source?: string
  author?: string
  title?: string
  at: number
}

/** A stand-in a builder still needs: what it is, its kind (picture, sound, music), the feature it is for. */
export interface AssetNeed {
  what: string
  kind?: string
  for?: string
}

const RECORDS = join('.plotter', 'assets.json')
export const NEEDS_DIR = join('.plotter', 'asset-needs')
export const CREDITS = 'CREDITS.md'

export function readRecords(root: string): AssetRecord[] {
  try {
    const list = JSON.parse(readFileSync(join(root, RECORDS), 'utf8')) as AssetRecord[]
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** Adds records (a path recorded again takes its new terms) and writes CREDITS.md from them all. */
export function saveRecords(root: string, added: Omit<AssetRecord, 'at'>[]): AssetRecord[] {
  if (!added.length) return readRecords(root)
  const at = Date.now()
  const paths = new Set(added.map((a) => a.path))
  const list = [...readRecords(root).filter((r) => !paths.has(r.path)), ...added.map((a) => ({ ...a, at }))]
  mkdirSync(join(root, '.plotter'), { recursive: true })
  writeAtomic(join(root, RECORDS), JSON.stringify(list))
  writeAtomic(join(root, CREDITS), creditsText(list))
  return list
}

/** A licence that asks to be credited (CC BY and its kinds). */
export const asksCredit = (license: string): boolean => /\bBY\b|attribution/i.test(license) && !/\bCC0\b|public domain/i.test(license)
/** A licence that rules out selling what uses it. */
export const nonCommercial = (license: string): boolean => /\bNC\b|non-?commercial|personal use only|not for (commercial|resale)/i.test(license)

/** CREDITS.md: the records by licence, those that ask for credit first, each with its title, author and source. */
export function creditsText(list: AssetRecord[]): string {
  const groups = new Map<string, AssetRecord[]>()
  for (const r of [...list].sort((a, b) => a.path.localeCompare(b.path))) groups.set(r.license, [...(groups.get(r.license) ?? []), r])
  const order = [...groups.keys()].sort((a, b) => Number(asksCredit(b)) - Number(asksCredit(a)) || a.localeCompare(b))
  const line = (r: AssetRecord): string => {
    const what = [r.title ? `"${r.title}"` : '', r.author ? `by ${r.author}` : ''].filter(Boolean).join(' ')
    return `- \`${r.path}\`${what ? `: ${what}` : ''}${r.source ? ` (${r.source})` : ''}`
  }
  return [
    '# Credits',
    '',
    'Pictures, sounds and music in this project made by others, by licence.',
    '',
    ...order.flatMap((l) => [`## ${l}`, '', ...(asksCredit(l) ? [] : ['No credit needed; thanks to their makers.', '']), ...groups.get(l)!.map(line), '']),
    '<!-- Written by Plotter from .plotter/assets.json: record an asset again to change it. -->',
    ''
  ].join('\n')
}

/** A path inside the project, with forward slashes, or null when it leaves the folder. */
function inside(root: string, path: string): string | null {
  const rel = relative(root, resolve(root, path))
  return !rel || rel.startsWith('..') || isAbsolute(rel) ? null : rel.replace(/\\/g, '/')
}

export interface RecordItem {
  path: string
  license: string
  source?: string
  author?: string
  title?: string
  /** the need it fills, by its what */
  need?: string
}

/**
 * Records files brought into the project (a download, a free set): each must be inside it and there, with a licence.
 * Every file is checked first, so a wrong one records nothing. Needs named are crossed off.
 */
export function recordAssets(folder: string, items: RecordItem[]): { recorded: number; notes: string[]; needsLeft: number } {
  const root = resolve(folder)
  const s = (v: unknown, n: number): string => String(v ?? '').trim().slice(0, n)
  const clean = items.slice(0, 100).map((i) => ({ path: inside(root, s(i.path, 300)), license: s(i.license, 120), source: s(i.source, 300), author: s(i.author, 160), title: s(i.title, 120), need: s(i.need, 200), given: s(i.path, 300) }))
  const wrong = clean.filter((c) => !c.path || !existsSync(join(root, c.path)))
  if (wrong.length) throw new Error(`Not a file in the project: ${wrong.map((w) => w.given).join(', ')}.`)
  const unlicensed = clean.filter((c) => !c.license)
  if (unlicensed.length) throw new Error(`No licence given for ${unlicensed.map((u) => u.path).join(', ')}: find it on the page it came from.`)
  saveRecords(
    root,
    clean.map((c) => ({ path: c.path!, license: c.license, ...(c.source ? { source: c.source } : {}), ...(c.author ? { author: c.author } : {}), ...(c.title ? { title: c.title } : {}) }))
  )
  const notes = [
    ...clean.filter((c) => nonCommercial(c.license)).map((c) => `${c.path}: its licence rules out selling, so the release check will hold it; find another unless the game is never sold.`),
    ...clean.filter((c) => asksCredit(c.license) && !c.author).map((c) => `${c.path}: its licence asks for credit: record it again with its author.`),
    ...clean.filter((c) => /\bSA\b|share-?alike/i.test(c.license)).map((c) => `${c.path}: share-alike: a changed version goes out under the same licence.`)
  ]
  const met = new Set(clean.map((c) => c.need.toLowerCase()).filter(Boolean))
  if (met.size) crossOff(root, met)
  return { recorded: clean.length, notes, needsLeft: readNeeds(root).length }
}

/** The stand-ins still needed, from every builder's file. */
export function readNeeds(root: string): AssetNeed[] {
  const dir = join(root, NEEDS_DIR)
  let names: string[] = []
  try {
    names = readdirSync(dir).filter((n) => n.endsWith('.json'))
  } catch {
    return []
  }
  return names.flatMap((n) => {
    try {
      const list = JSON.parse(readFileSync(join(dir, n), 'utf8')) as AssetNeed[]
      return Array.isArray(list) ? list.filter((x) => x && typeof x.what === 'string' && x.what.trim()) : []
    } catch {
      return []
    }
  })
}

/** Takes the needs met out of every builder's file (a file left empty goes). */
function crossOff(root: string, met: Set<string>): void {
  const dir = join(root, NEEDS_DIR)
  let names: string[] = []
  try {
    names = readdirSync(dir).filter((n) => n.endsWith('.json'))
  } catch {
    return
  }
  for (const n of names) {
    try {
      const list = JSON.parse(readFileSync(join(dir, n), 'utf8')) as AssetNeed[]
      const left = list.filter((x) => !met.has(String(x?.what ?? '').trim().toLowerCase()))
      if (left.length === list.length) continue
      if (left.length) writeAtomic(join(dir, n), JSON.stringify(left, null, 1))
      else rmSync(join(dir, n), { force: true })
    } catch {
      /* not a list: left as it is */
    }
  }
}

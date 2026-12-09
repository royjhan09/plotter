import { lstat, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { DiskGroup, DiskSummary } from '../shared/api'
import type { EventDay } from './eventSummary'

/**
 * Analysis › Disk: what fills Plotter's data folder, by what it is. Your work is what Plotter writes itself; the
 * browser profile's entries are Chromium's, told apart by Chromium's naming (Capitalised or snake_case names, .bdic
 * dictionaries; Plotter's own are lower-case kebab or camel), and among them the caches are those Chromium names a
 * cache (…Cache…, also inside Service Worker and each partition). Nothing here deletes anything: Clear goes through
 * the sessions' own calls.
 */
const isChromium = (name: string): boolean => /^[A-Z]/.test(name) || name.includes('_') || name.endsWith('.bdic')
const isCache = (name: string): boolean => name.includes('Cache')
/** At most this many entries of a folder are looked at together (a cache holds thousands of files). */
const AT_ONCE = 64

/** A file's or folder's size in bytes (links are not followed; what cannot be read counts as 0). */
export async function sizeOf(path: string): Promise<number> {
  const st = await lstat(path).catch(() => null)
  if (!st || st.isSymbolicLink()) return 0
  if (!st.isDirectory()) return st.size
  const names = await readdir(path).catch(() => [] as string[])
  let n = 0
  for (let i = 0; i < names.length; i += AT_ONCE) n += (await Promise.all(names.slice(i, i + AT_ONCE).map((x) => sizeOf(join(path, x))))).reduce((a, b) => a + b, 0)
  return n
}

interface Profile {
  cache: number
  site: number
  dicts: number
  parts: { name: string; cache: number; site: number }[]
}

/** A browser profile's entries split into caches, site data (sign-ins, storage) and spell-check dictionaries. */
async function profile(dir: string, names: string[]): Promise<Profile> {
  const out: Profile = { cache: 0, site: 0, dicts: 0, parts: [] }
  for (const name of names) {
    const p = join(dir, name)
    if (name === 'Partitions') {
      for (const sub of await readdir(p).catch(() => [] as string[])) {
        const r = await profile(join(p, sub), await readdir(join(p, sub)).catch(() => [] as string[]))
        out.parts.push({ name: sub, cache: r.cache, site: r.site + r.dicts })
      }
    } else if (name === 'Service Worker') {
      for (const sub of await readdir(p).catch(() => [] as string[])) out[isCache(sub) ? 'cache' : 'site'] += await sizeOf(join(p, sub))
    } else if (isCache(name)) out.cache += await sizeOf(p)
    else if (name === 'Dictionaries' || name.endsWith('.bdic')) out.dicts += await sizeOf(p)
    else out.site += await sizeOf(p)
  }
  return out
}

export interface DiskPlaces {
  /** Plotter's data folder. */
  dataDir: string
  /** The browser profile this copy runs on: the data folder itself, or a folder in it (the dev copy's). */
  profileDir: string
  /** The dev copy's profile folder, in the data folder (the other copy's, when this copy is the desktop app). */
  devProfileDir: string
  /** Tools Plotter downloaded into the data folder, by their folder name. */
  tools: { name: string; dir: string }[]
  /** Names for the browser partitions (their folder names), e.g. the browser pane's. */
  partitions: Record<string, string>
}

/** Measures the data folder by what each part is (largest first in each group; empty parts left out). */
export async function measureDisk(at: DiskPlaces): Promise<DiskGroup[]> {
  const top = await readdir(at.dataDir).catch(() => [] as string[])
  const inside = relative(at.dataDir, at.profileDir)
  const dev = relative(at.dataDir, at.devProfileDir)
  const toolDirs = new Set(at.tools.map((t) => t.dir))
  const chromium = top.filter(isChromium)
  const own = inside === '' ? chromium : await readdir(at.profileDir).catch(() => [] as string[])
  const prof = await profile(at.profileDir, own)
  // the other copy's browser data: the dev copy's profile (from the desktop app), or the desktop app's (from the dev copy)
  const other = inside === '' ? (top.includes(dev) ? await sizeOf(at.devProfileDir) : 0) : (await Promise.all(chromium.map((n) => sizeOf(join(at.dataDir, n))))).reduce((a, b) => a + b, 0)
  const work = await Promise.all(top.filter((n) => !isChromium(n) && !toolDirs.has(n) && n !== inside && n !== dev).map(async (name) => ({ name, bytes: await sizeOf(join(at.dataDir, name)) })))
  const tools = await Promise.all(at.tools.map(async (t) => ({ name: t.name, bytes: await sizeOf(join(at.dataDir, t.dir)) })))
  const part = (n: string): string => at.partitions[n] ?? n
  const groups: DiskGroup[] = [
    { kind: 'work', items: work },
    { kind: 'caches', items: [{ name: 'The window', bytes: prof.cache }, ...prof.parts.map((p) => ({ name: part(p.name), bytes: p.cache }))] },
    { kind: 'tools', items: [...tools, { name: 'Spell-check', bytes: prof.dicts }] },
    { kind: 'site', items: [{ name: 'The window', bytes: prof.site }, ...prof.parts.map((p) => ({ name: part(p.name), bytes: p.site }))] },
    { kind: 'other', items: [{ name: inside === '' ? 'The test copy' : 'The desktop app', bytes: other }] }
  ].map((g) => {
    const items = g.items.filter((x) => x.bytes > 0).sort((a, b) => b.bytes - a.bytes)
    return { kind: g.kind as DiskGroup['kind'], bytes: items.reduce((n, x) => n + x.bytes, 0), items }
  })
  return groups.filter((g) => g.bytes > 0)
}

/** The daily snapshot to note: each group's size (kind disk, name the group, n its bytes). */
export const snapshotOf = (groups: DiskGroup[]): { kind: 'disk'; name: string; n: number }[] => groups.map((g) => ({ kind: 'disk', name: g.kind, n: g.bytes }))

/** The data folder's size on each day of the range, from that day's last snapshot (0: none that day). */
export function diskPerDay(days: { day: string; r: EventDay }[], range: string[]): DiskSummary['perDay'] {
  const byDay = new Map(days.map((d) => [d.day, d.r]))
  return range.map((day) => ({
    day,
    bytes: Object.entries(byDay.get(day) ?? {})
      .filter(([k]) => k.startsWith('disk|'))
      .reduce((n, [, r]) => n + r.last, 0)
  }))
}

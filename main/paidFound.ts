import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FoundService } from '../shared/api'
import { writeAtomic } from './files'
import { run } from './projectAnalysis'

/**
 * The paid services a project's code calls (an AI, sound, 3D on someone's key), found by the release-check script
 * on this PC with no model call, so a cost is noticed before the app ever runs. What it found is kept per folder
 * with the print of what it read; the script reads again only when that changed.
 */

const SCAN_TIMEOUT_MS = 60_000
type Kept = Record<string, { print: string; services: FoundService[] }>
const file = (): string => join(app.getPath('userData'), 'paid-found.json')
let kept: Kept | null = null

function readKept(): Kept {
  if (kept) return kept
  try {
    kept = JSON.parse(readFileSync(file(), 'utf8')) as Kept
  } catch {
    kept = {}
  }
  return kept
}

/** What the last look found in this folder (undefined: never looked). */
export const paidFoundNow = (folder: string): FoundService[] | undefined => readKept()[folder]?.services

/** Looks again (reading nothing when nothing changed) and returns what its code calls; the last list if the look fails. */
export async function paidFound(folder: string): Promise<FoundService[]> {
  const had = readKept()[folder]
  const script = join(app.getAppPath(), 'scripts', 'release-check.mjs')
  const r = await run('node', [script, '--root', folder, '--services', '--json', ...(had ? ['--since', had.print] : [])], folder, SCAN_TIMEOUT_MS)
  try {
    const out = JSON.parse(r.out.trim().split(/\r?\n/).at(-1) ?? '') as { print: string; same?: boolean; services: FoundService[] }
    if (out.same && had) return had.services
    kept = { ...readKept(), [folder]: { print: out.print, services: out.services } }
    writeAtomic(file(), JSON.stringify(kept))
    return out.services
  } catch {
    return had?.services ?? []
  }
}

/** A removed project's folder is forgotten. */
export function forgetPaidFound(folder: string): void {
  const k = readKept()
  if (!(folder in k)) return
  const { [folder]: _gone, ...rest } = k
  kept = rest
  writeAtomic(file(), JSON.stringify(rest))
}

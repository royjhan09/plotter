import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * Saving and reading files safely and cheaply, with nothing but Node: a part of the desktop starter as it is (see
 * the Parts library), so every app made from it saves the same way.
 */

/**
 * Writes a file whole or not at all: to a temporary file beside it, then renamed over it, so a crash or a second
 * process never leaves half a file. Its folder is made when missing.
 */
export function writeAtomic(path: string, data: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.${process.pid}.tmp`
  writeFileSync(tmp, data)
  renameSync(tmp, path)
}

/**
 * A file read once and kept until its size or time changes (a stat per call instead of a read and a parse): for
 * files read on every call that change rarely (a kit's change log, its components). The value is shared: never change
 * it in place. Throws as readFileSync does when the file is missing.
 */
const kept = new Map<string, { mtimeMs: number; size: number; value: unknown }>()
const KEPT_CAP = 400
export function readKept<T>(path: string, parse: (text: string) => T): T {
  const st = statSync(path)
  const k = kept.get(path)
  if (k && k.mtimeMs === st.mtimeMs && k.size === st.size) return k.value as T
  const value = parse(readFileSync(path, 'utf8'))
  kept.delete(path)
  kept.set(path, { mtimeMs: st.mtimeMs, size: st.size, value })
  if (kept.size > KEPT_CAP) kept.delete(kept.keys().next().value!)
  return value
}

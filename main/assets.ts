import { app } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { writeAtomic } from './store'
import { assetsChanged } from './appEvents'
import { oneJson } from './openai'
import { generateWithKey, imageKeyStatus } from '@private/main/images'
import { stackKey } from '@private/main/gameStack'
import { BUILT_IN, kindOfFile, searchAssets, type Asset, type AssetDraft, type AssetKind, type MakeStatus } from '../shared/assets'

/**
 * The asset library on disk (userData/assets): each imported or kept file once (files/<hash>.<ext>), and a small index
 * of what each is (index.json), filled in by the AI when files are imported (one call per batch, from their file and
 * folder names). Built-in pieces and sounds are not stored: they come with Plotter.
 */

const dir = (): string => join(app.getPath('userData'), 'assets')
const filesDir = (): string => join(dir(), 'files')
let cache: Asset[] | null = null

function stored(): Asset[] {
  if (cache) return cache
  try {
    cache = (JSON.parse(readFileSync(join(dir(), 'index.json'), 'utf8')) as { assets: Asset[] }).assets ?? []
  } catch {
    cache = []
  }
  return cache
}
function write(list: Asset[]): void {
  mkdirSync(dir(), { recursive: true })
  writeAtomic(join(dir(), 'index.json'), JSON.stringify({ assets: list }))
  cache = list
  assetsChanged()
}

export const listAssets = (): Asset[] => [...BUILT_IN, ...stored()]

/** The best matches for a search, of one kind or all (capped: a list, not the library). */
export const findAssets = (query: string, kind?: AssetKind): Asset[] => searchAssets(listAssets(), String(query ?? ''), kind).slice(0, 120)

/** An asset's file as a data URL (a picture to place, a sound to play); null for built-ins and missing files. */
export function assetData(id: string): string | null {
  const a = stored().find((x) => x.id === id)
  if (!a?.file) return null
  try {
    return `data:${a.mime ?? 'application/octet-stream'};base64,${readFileSync(join(filesDir(), a.file)).toString('base64')}`
  } catch {
    return null
  }
}

const DEFAULT_AREA: Record<AssetKind, string> = { piece: 'Pieces', picture: 'Pictures', sound: 'Effects', music: 'Music', voice: 'Voice' }
const prettyName = (file: string): string =>
  file
    .replace(/\.[^.]+$/, '')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (c) => c.toUpperCase())
    .slice(0, 60) || 'Untitled'

/**
 * Brings files into the library (pictures and sounds; anything else is left out): each stored once by its content, so
 * the same file twice is one asset. The AI then names and sorts the new ones, in the background.
 */
export function importAssets(files: { name: string; mime: string; data: string; from?: string; license?: string }[]): Asset[] {
  mkdirSync(filesDir(), { recursive: true })
  const list = [...stored()]
  const added: Asset[] = []
  for (const f of files.slice(0, 200)) {
    const kind = kindOfFile(String(f.mime ?? ''), String(f.name ?? ''))
    const m = /^data:([^;,]+)?(;base64)?,/.exec(String(f.data ?? ''))
    if (!kind || !m) continue
    const bytes = Buffer.from(String(f.data).slice(m[0].length), m[2] ? 'base64' : 'utf8')
    if (bytes.length > 30_000_000) continue
    const hash = createHash('sha1').update(bytes).digest('hex')
    if (list.some((a) => a.file?.startsWith(hash))) continue
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(f.name)?.[1] ?? 'bin').toLowerCase()
    const file = `${hash}.${ext}`
    if (!existsSync(join(filesDir(), file))) writeAtomic(join(filesDir(), file), bytes)
    const a: Asset = { id: `a${hash.slice(0, 10)}`, kind, name: prettyName(f.name), area: DEFAULT_AREA[kind], tags: [], about: '', source: 'imported', file, mime: m[1] || f.mime, from: String(f.from || f.name).slice(0, 200), ...(f.license ? { license: String(f.license).slice(0, 200) } : {}), organized: false, addedAt: Date.now() }
    list.push(a)
    added.push(a)
  }
  if (added.length) {
    write(list)
    void organizeAssets(added.map((a) => a.id)).catch(() => undefined)
  }
  return added
}

const ORGANIZE = `You sort an asset library for making games and apps, so the user and an AI can find what fits by searching. For each asset you get its id, kind and where it came from (folder and file name). Answer with JSON only: {"items":[{"id":"…","name":"…","area":"…","tags":["…"],"about":"…","does":"…"}]}, one item per asset.
- name: short and plain (Coin, Forest tree, Jump, Forest theme).
- area: what it is for, reusing these when one fits: Characters, Pickups, Hazards, Platforms, Goals, Scenery, Backgrounds, Game interface, Menus, Buttons, Icons, Text, Effects, Music, Voice.
- tags: 3–6 words someone might search for (what it is, its style, its mood).
- about: what it looks or sounds like, in a few words.
- Something made by AI says its style in brackets: put the style in tags too (pixel art, watercolour…).
- does: only for a piece with an obvious use in a game (a coin: "Collect it: the coin counter goes up by one"; a spike: "Touching it hurts the player"); else leave it out.
Read the folder names too: a pack's folders often say what is inside (enemies/, ui/, sfx/).`

/** The AI names and sorts imported assets from their file and folder names (one call per 60). */
export async function organizeAssets(ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 60) {
    const batch = stored().filter((a) => ids.slice(i, i + 60).includes(a.id))
    if (!batch.length) continue
    const out = await oneJson(ORGANIZE, batch.map((a) => `${a.id} | ${a.kind} | ${a.from ?? a.name}`).join('\n'), 'assets:organize')
    const items = Array.isArray(out['items']) ? (out['items'] as Record<string, unknown>[]) : []
    const s = (v: unknown, n: number): string => String(v ?? '').trim().slice(0, n)
    write(
      stored().map((a) => {
        const it = items.find((x) => x['id'] === a.id)
        if (!it) return a
        const does = s(it['does'], 200)
        return { ...a, name: s(it['name'], 60) || a.name, area: s(it['area'], 40) || a.area, tags: Array.isArray(it['tags']) ? (it['tags'] as unknown[]).map((t) => s(t, 30)).filter(Boolean).slice(0, 8) : a.tags, about: s(it['about'], 160) || a.about, ...(does ? { does } : {}), organized: true }
      })
    )
  }
}

// ── making: the AI draws a picture or makes a sound, music or a voice line, as a draft the user keeps or uses ──

const ELEVEN = 'https://api.elevenlabs.io/v1'
/** What can be made now: pictures with the user's image key, sounds with their ElevenLabs key. */
export const makeStatus = (): MakeStatus => ({ picture: imageKeyStatus().on, sound: !!stackKey('elevenlabs') })

const shortName = (about: string): string => about.replace(/[.!?].*$/, '').trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 40) || 'Made by AI'

/** A voice from the user's ElevenLabs account to speak with (a ready-made one first), found once. */
let voice: string | null = null
async function voiceOf(key: string): Promise<string> {
  if (voice) return voice
  const r = await fetch(`${ELEVEN}/voices`, { headers: { 'xi-api-key': key } })
  if (!r.ok) throw new Error(`ElevenLabs would not list your voices (${r.status}).`)
  const list = ((await r.json()) as { voices?: { voice_id: string; category?: string }[] }).voices ?? []
  voice = (list.find((v) => v.category === 'premade') ?? list[0])?.voice_id ?? null
  if (!voice) throw new Error('Your ElevenLabs account has no voices to speak with.')
  return voice
}

/**
 * Makes one asset from a description, billed to the user's own key: a picture with their image model (one object on a
 * clear background, in the look given), or with ElevenLabs a sound effect, a piece of music, or a voice line (the words
 * are spoken). Not kept until the user keeps or uses it.
 */
export async function makeAsset(kind: AssetKind, about: string, look?: string): Promise<AssetDraft> {
  const ask = String(about ?? '').trim().slice(0, 400)
  if (!ask) throw new Error('Say what to make.')
  if (kind === 'picture' || kind === 'piece') {
    const prompt = `${ask}. One game or app asset alone on a plain transparent background, centred, whole and uncropped, with nothing else in the picture.${look?.trim() ? ` Style: ${look.trim().slice(0, 200)}.` : ''}`
    const data = await generateWithKey({ prompt, size: '1024x1024', transparent: true })
    return { draft: true, kind: 'picture', name: shortName(ask), about: ask, mime: 'image/png', data, ...(look?.trim() ? { look: look.trim().slice(0, 200) } : {}) }
  }
  const key = stackKey('elevenlabs')
  if (!key) throw new Error('Making sounds needs an ElevenLabs key: add it in a game project’s tools (Sound).')
  const call = async (url: string, body: Record<string, unknown>): Promise<string> => {
    const r = await fetch(url, { method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' }, body: JSON.stringify(body) })
    if (!r.ok) throw new Error(`ElevenLabs could not make it (${r.status}): ${(await r.text()).slice(0, 200)}`)
    return `data:audio/mpeg;base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`
  }
  const data =
    kind === 'music'
      ? await call(`${ELEVEN}/music?output_format=mp3_44100_128`, { prompt: ask, music_length_ms: 30000 })
      : kind === 'voice'
        ? await call(`${ELEVEN}/text-to-speech/${await voiceOf(key)}?output_format=mp3_44100_128`, { text: ask, model_id: 'eleven_multilingual_v2' })
        : await call(`${ELEVEN}/sound-generation?output_format=mp3_44100_128`, { text: ask })
  return { draft: true, kind, name: shortName(ask), about: ask, mime: 'audio/mpeg', data }
}

/** Keeps something the AI made in the library (the user kept it, or used it), named and sorted by the AI. */
export function keepAsset(d: AssetDraft): Asset {
  const m = /^data:([^;,]+)?;base64,/.exec(String(d?.data ?? ''))
  if (!m) throw new Error('That is not a picture or a sound.')
  const bytes = Buffer.from(d.data.slice(m[0].length), 'base64')
  const hash = createHash('sha1').update(bytes).digest('hex')
  const list = [...stored()]
  const have = list.find((a) => a.file?.startsWith(hash))
  if (have) return have
  mkdirSync(filesDir(), { recursive: true })
  const file = `${hash}.${d.mime === 'image/png' ? 'png' : d.mime === 'audio/mpeg' ? 'mp3' : 'bin'}`
  writeAtomic(join(filesDir(), file), bytes)
  const a: Asset = { id: `a${hash.slice(0, 10)}`, kind: d.kind, name: String(d.name || 'Made by AI').slice(0, 60), area: DEFAULT_AREA[d.kind], tags: [], about: String(d.about ?? '').slice(0, 160), source: 'ai', file, mime: d.mime, from: `Made by AI: ${String(d.about ?? '').slice(0, 160)}${d.look ? ` (style: ${String(d.look).slice(0, 120)})` : ''}`, license: 'Made with your own AI key', organized: false, addedAt: Date.now() }
  write([...list, a])
  void organizeAssets([a.id]).catch(() => undefined)
  return a
}

/** Changes what an asset is called or how it is sorted (the user's word wins over the AI's). */
export function updateAsset(id: string, patch: Partial<Pick<Asset, 'name' | 'area' | 'tags' | 'about' | 'does' | 'license'>>): Asset {
  const list = stored()
  const i = list.findIndex((a) => a.id === id)
  if (i < 0) throw new Error('That asset is not in the library (built-in ones cannot be changed).')
  const a = { ...list[i]!, ...patch, organized: true }
  write(list.map((x, k) => (k === i ? a : x)))
  return a
}

/** Takes an asset out of the library, and its file with it (pieces already placed keep their own copy of a picture). */
export function removeAsset(id: string): void {
  const a = stored().find((x) => x.id === id)
  if (!a) return
  write(stored().filter((x) => x.id !== id))
  if (a.file) rmSync(join(filesDir(), a.file), { force: true })
}

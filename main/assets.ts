import { app, nativeImage } from 'electron'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { writeAtomic } from './files'
import { saveRecords } from './assetRecords'
import { assetsChanged } from './appEvents'
import { oneJson } from './openai'
import { paid } from './eventRecord'
import { generateWithKey, imageKeyStatus } from '@private/main/images'
import { toolKey } from '@private/main/gameStack'
import { ASSET_KINDS, BUILT_IN, GAME_MOMENTS, kindOfFile, nearestAssets, searchAssets, type Asset, type AssetDraft, type AssetKind, type MakeStatus, type PixelFacing, type SoundOn } from '../shared/assets'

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

/** How many of each kind the library holds. */
export function assetCounts(): Record<AssetKind, number> {
  const out = Object.fromEntries(ASSET_KINDS.map((k) => [k.id, 0])) as Record<AssetKind, number>
  for (const a of listAssets()) out[a.kind]++
  return out
}

/**
 * A picture's thumbnail (the size it is shown in lists), made once and kept beside the files; a picture the thumbnailer
 * cannot read (an SVG) is small already and comes whole.
 */
export function assetThumb(id: string): string | null {
  const a = stored().find((x) => x.id === id)
  if (!a?.file || a.kind !== 'picture') return null
  const thumb = join(dir(), 'thumbs', a.file.replace(/\.[^.]+$/, '.png'))
  try {
    if (existsSync(thumb)) return `data:image/png;base64,${readFileSync(thumb).toString('base64')}`
    const img = nativeImage.createFromPath(join(filesDir(), a.file))
    if (img.isEmpty()) return assetData(id)
    const { width, height } = img.getSize()
    const png = (width > 240 || height > 240 ? img.resize(width >= height ? { width: 240, quality: 'good' } : { height: 240, quality: 'good' }) : img).toPNG()
    mkdirSync(join(dir(), 'thumbs'), { recursive: true })
    writeAtomic(thumb, png)
    return `data:image/png;base64,${png.toString('base64')}`
  } catch {
    return null
  }
}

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
export function importAssets(files: { name: string; mime: string; data: string; from?: string; license?: string }[], later = false): Asset[] {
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
    // a file from a dropped folder keeps the pack it came in (its top folder), so a game's sounds can stay to one pack
    const from = String(f.from || f.name).slice(0, 200)
    const pack = from.includes('/') ? from.split('/')[0]!.trim().slice(0, 60) : ''
    const a: Asset = { id: `a${hash.slice(0, 10)}`, kind, name: prettyName(f.name), area: DEFAULT_AREA[kind], tags: [], about: '', source: 'imported', file, mime: m[1] || f.mime, from, ...(pack ? { pack } : {}), ...(f.license ? { license: String(f.license).slice(0, 300) } : {}), organized: false, addedAt: Date.now() }
    list.push(a)
    added.push(a)
  }
  if (added.length) {
    write(list)
    // a pack brought in over several calls is sorted once, when the last part is in (later: the caller asks then)
    if (!later) void organizeAssets(added.map((a) => a.id)).catch(() => undefined)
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

const BY_FOLDER = `You sort a big asset pack for making games and apps, by its folders, so the user and an AI can find what fits by searching. For each folder you get its path, how many files of each kind it holds, and a few of their file names. Answer with JSON only: {"folders":[{"folder":"…","area":"…","tags":["…"],"about":"…"}]}, one item per folder.
- area: what its files are for, reusing these when one fits: Characters, Pickups, Hazards, Platforms, Goals, Scenery, Backgrounds, Game interface, Menus, Buttons, Icons, Text, Effects, Music, Voice.
- tags: 3–6 words someone might search for (what they are, their style, their mood), the same for every file in it.
- about: what the files are, in a few words (Coin and gem pickup sounds).`

/** Where a file sits in what was brought in: its folders, without the file name. */
const folderOf = (a: Asset): string => (a.from ?? '').split('/').slice(0, -1).join('/')

/**
 * The AI names and sorts imported assets from their file and folder names: a few at a time one by one (one call per
 * 60), a big pack by its folders (one call per 80 folders, every file in a folder sorted alike, named from its file).
 */
export async function organizeAssets(ids: string[]): Promise<void> {
  if (ids.length > 60) return organizeByFolder(ids)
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

async function organizeByFolder(ids: string[]): Promise<void> {
  const want = new Set(ids)
  const folders = new Map<string, Asset[]>()
  for (const a of stored()) if (want.has(a.id)) folders.set(folderOf(a), [...(folders.get(folderOf(a)) ?? []), a])
  const all = [...folders]
  const s = (v: unknown, n: number): string => String(v ?? '').trim().slice(0, n)
  for (let i = 0; i < all.length; i += 80) {
    const part = all.slice(i, i + 80)
    const lines = part.map(([folder, list]) => {
      const kinds = Object.entries(list.reduce<Record<string, number>>((m, a) => ((m[a.kind] = (m[a.kind] ?? 0) + 1), m), {}))
        .map(([k, n]) => `${n} ${k}`)
        .join(', ')
      return `${folder || '(top)'} | ${kinds} | ${list
        .slice(0, 6)
        .map((a) => (a.from ?? a.name).split('/').pop())
        .join(', ')}`
    })
    const out = await oneJson(BY_FOLDER, lines.join('\n'), 'assets:organize')
    const items = Array.isArray(out['folders']) ? (out['folders'] as Record<string, unknown>[]) : []
    const by = new Map<string, Record<string, unknown>>()
    for (const it of items) by.set(String(it['folder'] ?? '').replace(/^\(top\)$/, ''), it)
    const sorted = new Map<string, Partial<Asset>>()
    for (const [folder, list] of part) {
      const it = by.get(folder)
      const patch: Partial<Asset> = { organized: true }
      if (it) {
        const area = s(it['area'], 40)
        const about = s(it['about'], 160)
        if (area) patch.area = area
        if (about) patch.about = about
        if (Array.isArray(it['tags'])) patch.tags = (it['tags'] as unknown[]).map((t) => s(t, 30)).filter(Boolean).slice(0, 8)
      }
      for (const a of list) sorted.set(a.id, patch)
    }
    write(stored().map((a) => (sorted.has(a.id) ? { ...a, ...sorted.get(a.id) } : a)))
  }
}

/** The packs in the library (the top folders things were brought in with), with how many of each kind they hold. */
export function assetPacks(): { pack: string; counts: Partial<Record<AssetKind, number>> }[] {
  const by = new Map<string, Partial<Record<AssetKind, number>>>()
  for (const a of stored()) {
    if (!a.pack) continue
    const c = by.get(a.pack) ?? {}
    c[a.kind] = (c[a.kind] ?? 0) + 1
    by.set(a.pack, c)
  }
  return [...by].map(([pack, counts]) => ({ pack, counts })).sort((x, y) => x.pack.localeCompare(y.pack))
}

// ── matching sounds: the AI picks, from one pack, the sound for each of a game's moments (the user listens and swaps) ──

const MATCH = `You pick sound effects for a game from the user's library, so they sound like one game. You get the moments to fill and the sounds to choose from, one per line: id | name | area | tags | what it is | pack. Answer with JSON only: {"sounds":{"pickup":"id","jump":"id",…}}: for each moment the one sound that fits it best, short and clear for a moment that repeats (a pickup, a jump), fuller for one that ends a level. Keep to one pack when one can fill them, so the tone matches. Leave a moment out when nothing fits it.`

/**
 * The library's sound for each of a game's moments, picked by the AI in one call from one pack (or from all sound
 * effects), from a one-line index of them (the newest 300).
 */
export async function matchSounds(pack?: string): Promise<Partial<Record<SoundOn, string>>> {
  const pool = stored()
    .filter((a) => a.kind === 'sound' && a.file && (!pack || a.pack === pack))
    .sort((x, y) => y.addedAt - x.addedAt)
    .slice(0, 300)
  if (!pool.length) throw new Error(pack ? `The pack “${pack}” has no sound effects.` : 'The library has no sound effects yet: bring in a pack first.')
  const ask = `Moments:\n${GAME_MOMENTS.map((m) => `- ${m.on}: when ${m.what}`).join('\n')}\n\nSounds:\n${pool.map((a) => `${a.id} | ${a.name} | ${a.area} | ${a.tags.join(', ')} | ${a.about.slice(0, 60)} | ${a.pack ?? ''}`).join('\n')}`
  const out = await oneJson(MATCH, ask, 'assets:match')
  const got = (out['sounds'] ?? {}) as Record<string, unknown>
  const picked: Partial<Record<SoundOn, string>> = {}
  for (const m of GAME_MOMENTS) {
    const id = String(got[m.on] ?? '')
    if (pool.some((a) => a.id === id)) picked[m.on] = id
  }
  return picked
}

// ── making: the AI draws a picture or makes a sound, music or a voice line, as a draft the user keeps or uses ──

const ELEVEN = 'https://api.elevenlabs.io/v1'
/** What can be made now: pictures with the user's image key, sounds with their ElevenLabs key. */
export const makeStatus = (): MakeStatus => ({ picture: imageKeyStatus().on, pixellab: !!toolKey('pixellab'), sound: !!toolKey('elevenlabs') })

// ── PixelLab: pixel art drawn by the user's own PixelLab account (v2), from words, or like a picture as its style ──

const PIXELLAB = 'https://api.pixellab.ai/v2'
/** The size PixelLab draws at: small enough that its background stays transparent (it does up to 200 × 200). */
const PIXEL_SIZE = 128

/** A picture as PixelLab takes it: its bytes in base64, no data: prefix. */
const pixelImage = (dataUrl: string): { type: 'base64'; base64: string } => ({ type: 'base64', base64: dataUrl.replace(/^data:[^,]*,/, '') })

/** How a drawing is made beyond its words: on a clear background or filling it, which way it faces, what it must not have. */
export interface PixelHow {
  clear?: boolean
  facing?: PixelFacing
  /** what not to draw (a colour or part the style picture keeps bringing in) */
  without?: string
}

/** A picture from PixelLab, and the dollars its answer says it cost (when it says). */
async function drawWithPixelLab(description: string, style: { data: string } | null, size: { w: number; h: number } = { w: PIXEL_SIZE, h: PIXEL_SIZE }, how: PixelHow = {}): Promise<{ data: string; usd?: number }> {
  const key = toolKey('pixellab')
  if (!key) throw new Error('Drawing with PixelLab needs its key: add it on PixelLab’s page in the Market (Generative AI).')
  const body: Record<string, unknown> = { description: description.slice(0, 1900), image_size: { width: size.w, height: size.h }, no_background: how.clear !== false }
  // words alone do not turn it or keep a colour out: the style picture wins over them
  if (how.facing) body['direction'] = how.facing
  if (how.without) body['negative_description'] = how.without.slice(0, 600)
  if (style) {
    // the picture lends its look, not its shape: at 60 a chest drawn like a key took the key's bow and stem
    body['style_image'] = pixelImage(style.data)
    body['style_strength'] = 35
  }
  const r = await fetch(`${PIXELLAB}/${style ? 'create-image-bitforge' : 'create-image-pixflux'}`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (r.status === 401) throw new Error('PixelLab did not accept your key: check it on PixelLab’s page in the Market.')
  if (r.status === 402) throw new Error('Your PixelLab account is out of credits.')
  if (r.status === 429 || r.status === 529) throw new Error('PixelLab is busy: try again in a moment.')
  if (!r.ok) throw new Error(`PixelLab could not draw it (${r.status}): ${(await r.text()).slice(0, 200)}`)
  const j = (await r.json()) as { image?: { base64?: string; format?: string }; usage?: { usd?: unknown } }
  const b64 = j.image?.base64
  if (!b64) throw new Error('PixelLab sent no picture back.')
  const usd = typeof j.usage?.usd === 'number' && j.usage.usd > 0 ? j.usage.usd : undefined
  return { data: b64.startsWith('data:') ? b64 : `data:image/${j.image?.format ?? 'png'};base64,${b64}`, ...(usd ? { usd } : {}) }
}

/** The sizes PixelLab draws, each side (past 200 its background is no longer clear). */
export const PIXEL_SIDES = { min: 16, max: 200 }

/** A side PixelLab draws: within its sizes (64 when none is given). */
export const pixelSide = (n: number): number => Math.max(PIXEL_SIDES.min, Math.min(PIXEL_SIDES.max, Math.round(n) || 64))

/**
 * Pixel art from PixelLab for a builder: what to draw, a picture whose look (not shape) it takes, at exactly the size
 * drawn, its size and how (see PixelHow); billed to the user's PixelLab account and recorded as a paid call.
 */
export async function pixelDraw(description: string, style: Buffer | null, w: number, h: number, how: PixelHow = {}): Promise<{ png: Buffer; usd?: number }> {
  const r = await paid('pixellab', () => drawWithPixelLab(description, style ? { data: `data:image/png;base64,${style.toString('base64')}` } : null, { w: pixelSide(w), h: pixelSide(h) }, how), (x) => (x.usd ? { usd: x.usd } : {}))
  return { png: Buffer.from(r.data.replace(/^data:[^,]*,/, ''), 'base64'), ...(r.usd ? { usd: r.usd } : {}) }
}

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
export async function makeAsset(kind: AssetKind, about: string, look?: string, styleOf?: string, using: 'image' | 'pixellab' = 'image'): Promise<AssetDraft> {
  const ask = String(about ?? '').trim().slice(0, 400)
  if (!ask) throw new Error('Say what to make.')
  if (kind === 'picture' || kind === 'piece') {
    // drawn like a picture in the library (a bought character, a kept drawing): it goes with the ask, small, as the model's reference
    const ref = styleOf ? styleReference(styleOf, using === 'pixellab' ? PIXEL_SIZE : 512) : null
    if (styleOf && !ref) throw new Error('That picture is no longer in the library: pick another to match.')
    const style = ref
      ? ` Style: match the reference picture exactly (its art style, palette, outline weight, shading and level of detail; it shows ${ref.asset.name.toLowerCase()}), but draw the new object, not a copy of it.${look?.trim() ? ` ${look.trim().slice(0, 200)}.` : ''}`
      : look?.trim()
        ? ` Style: ${look.trim().slice(0, 200)}.`
        : ''
    const said = ref ? `like “${ref.asset.name}”` : look?.trim().slice(0, 200)
    if (using === 'pixellab') {
      // PixelLab takes the picture as its style and the words as what to draw (pixel art is its own look)
      const { data } = await paid('pixellab', () => drawWithPixelLab(`${ask}, a single game asset${!ref && look?.trim() ? `, ${look.trim().slice(0, 200)}` : ''}`, ref), (r) => (r.usd ? { usd: r.usd } : {}))
      return { draft: true, kind: 'picture', name: shortName(ask), about: ask, mime: 'image/png', data, made: 'PixelLab', ...(said ? { look: said } : {}), ...(ref ? { styleOf: ref.asset.id } : {}) }
    }
    const prompt = `${ask}. One game or app asset alone on a plain transparent background, centred, whole and uncropped, with nothing else in the picture.${style}`
    const data = await generateWithKey({ prompt, size: '1024x1024', transparent: true, ...(ref ? { references: [ref.data] } : {}) })
    return { draft: true, kind: 'picture', name: shortName(ask), about: ask, mime: 'image/png', data, ...(said ? { look: said } : {}), ...(ref ? { styleOf: ref.asset.id } : {}) }
  }
  const key = toolKey('elevenlabs')
  if (!key) throw new Error('Making sounds needs an ElevenLabs key: add it on ElevenLabs’ page in the Market (Sound).')
  const call = (url: string, body: Record<string, unknown>): Promise<string> => paid('elevenlabs', () => callEleven(url, body))
  const callEleven = async (url: string, body: Record<string, unknown>): Promise<string> => {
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

/** A library picture as a drawing's style reference, at most `max` px (enough to show a style, and cheaper to send). */
function styleReference(id: string, max: number): { asset: Asset; data: string } | null {
  const asset = stored().find((a) => a.id === id && a.kind === 'picture' && a.file)
  if (!asset?.file) return null
  try {
    const img = nativeImage.createFromPath(join(filesDir(), asset.file))
    if (img.isEmpty()) {
      const whole = assetData(id)
      return whole ? { asset, data: whole } : null
    }
    const { width, height } = img.getSize()
    const small = width > max || height > max ? img.resize(width >= height ? { width: max, quality: 'good' } : { height: max, quality: 'good' }) : img
    return { asset, data: small.toDataURL() }
  } catch {
    return null
  }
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
  const a: Asset = { id: `a${hash.slice(0, 10)}`, kind: d.kind, name: String(d.name || 'Made by AI').slice(0, 60), area: DEFAULT_AREA[d.kind], tags: [], about: String(d.about ?? '').slice(0, 160), source: 'ai', file, mime: d.mime, from: `Made by AI${d.made ? ` with ${String(d.made).slice(0, 30)}` : ''}: ${String(d.about ?? '').slice(0, 160)}${d.look ? ` (style: ${String(d.look).slice(0, 120)})` : ''}`, license: 'Made with your own AI key', organized: false, addedAt: Date.now() }
  write([...list, a])
  void organizeAssets([a.id]).catch(() => undefined)
  return a
}

/** Changes what an asset is called or how it is sorted (the user's word wins over the AI's). */
export function updateAsset(id: string, patch: Partial<Pick<Asset, 'name' | 'area' | 'tags' | 'about' | 'does' | 'license'>>): Asset {
  const list = stored()
  const i = list.findIndex((a) => a.id === id)
  if (i < 0) throw new Error('That asset is not in the library (built-in ones cannot be changed).')
  // only what can be edited, and only as text (the file and where it came from stay as they are)
  const s = (v: unknown, n: number): string => String(v ?? '').trim().slice(0, n)
  const clean: Partial<Asset> = {}
  if (patch.name !== undefined) clean.name = s(patch.name, 60) || list[i]!.name
  if (patch.area !== undefined) clean.area = s(patch.area, 40) || list[i]!.area
  if (patch.tags !== undefined) clean.tags = (Array.isArray(patch.tags) ? patch.tags : String(patch.tags).split(',')).map((t) => s(t, 30)).filter(Boolean).slice(0, 12)
  if (patch.about !== undefined) clean.about = s(patch.about, 160)
  if (patch.does !== undefined) clean.does = s(patch.does, 300)
  if (patch.license !== undefined) clean.license = s(patch.license, 300)
  const a = { ...list[i]!, ...clean, organized: true }
  write(list.map((x, k) => (k === i ? a : x)))
  return a
}

/** Takes an asset out of the library, and its file with it (pieces already placed keep their own copy of a picture). */
export function removeAsset(id: string): void {
  const a = stored().find((x) => x.id === id)
  if (!a) return
  write(stored().filter((x) => x.id !== id))
  if (a.file) {
    rmSync(join(filesDir(), a.file), { force: true })
    rmSync(join(dir(), 'thumbs', a.file.replace(/\.[^.]+$/, '.png')), { force: true })
  }
}

// ── finding with the AI: when plain search finds little, the AI reads a one-line index and picks what fits ──

const FIND = `You find assets in a library for making games and apps. You get a search, then the library, one asset per line: id | kind | name | area | tags | what it is. Answer with JSON only: {"ids":["…"]}: the assets that fit the search best, best first, at most 8. Count an asset that would do the job or look right even when its words differ (a "treasure" search fits a gem or a coin; "boss music" fits an intense battle theme). Leave out what does not really fit; none fits: {"ids":[]}.`

/** The AI picks what fits a search that plain search found little for (one call over the kind's newest 300). */
export async function aiFindAssets(query: string, kind?: AssetKind): Promise<Asset[]> {
  const q = String(query ?? '').trim().slice(0, 200)
  if (!q) return []
  const pool = listAssets()
    .filter((a) => !kind || a.kind === kind)
    .sort((x, y) => y.addedAt - x.addedAt)
    .slice(0, 300)
  if (!pool.length) return []
  const lines = pool.map((a) => `${a.id} | ${a.kind} | ${a.name} | ${a.area} | ${a.tags.join(', ')} | ${a.about.slice(0, 80)}`)
  const out = await oneJson(FIND, `Search: ${q}\n\n${lines.join('\n')}`, 'assets:find')
  const ids = Array.isArray(out['ids']) ? (out['ids'] as unknown[]).map(String) : []
  return ids.map((id) => pool.find((a) => a.id === id)).filter((a): a is Asset => !!a).slice(0, 8)
}

// ── for an AI builder (Claude Code): the library's files, found and copied into the project it builds ──

/** The files in the library (pictures, sounds, music, voice) matching a search, as a builder reads them. */
export function libraryFiles(query: string, kind?: AssetKind): { id: string; kind: AssetKind; name: string; area: string; tags: string[]; about: string; type: string; license: string }[] {
  const files = stored().filter((a) => a.file && (!kind || a.kind === kind))
  const strict = searchAssets(files, String(query ?? ''), kind)
  return (strict.length ? strict : nearestAssets(files, String(query ?? ''), kind))
    .slice(0, 40)
    .map((a) => ({ id: a.id, kind: a.kind, name: a.name, area: a.area, tags: a.tags, about: a.about, type: (a.file ?? '').split('.').pop() ?? '', license: a.license ?? 'not recorded' }))
}

/** Whether the library has any files a builder could use (no files: it gets no library tools). */
export const hasLibraryFiles = (): boolean => stored().some((a) => !!a.file)

const fileSlug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'asset'

/**
 * Copies library files into a project folder (into `to`, inside the folder, default assets/), named after each asset
 * and never over a file already there; each comes with its licence, to credit.
 */
export function copyAssets(ids: string[], folder: string, to = 'assets'): { id: string; path: string; license: string }[] {
  const root = resolve(folder)
  const into = resolve(root, String(to || 'assets'))
  const rel = relative(root, into)
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('Copy into a folder inside the project.')
  // every id checked first, so a wrong one copies nothing
  const picked = ids.slice(0, 50).map((id) => stored().find((x) => x.id === id && x.file) ?? id)
  const missing = picked.filter((a): a is string => typeof a === 'string')
  if (missing.length) throw new Error(`No file in the library with id ${missing.join(', ')} (built-in pieces and sounds have no files).`)
  mkdirSync(into, { recursive: true })
  const out: { id: string; path: string; license: string }[] = []
  for (const a of picked as Asset[]) {
    const id = a.id
    if (!a.file) continue
    const ext = a.file.split('.').pop() ?? 'bin'
    let name = `${fileSlug(a.name)}.${ext}`
    for (let n = 2; existsSync(join(into, name)); n++) name = `${fileSlug(a.name)}-${n}.${ext}`
    copyFileSync(join(filesDir(), a.file), join(into, name))
    out.push({ id, path: relative(root, join(into, name)).replace(/\\/g, '/'), license: a.license ?? 'not recorded' })
  }
  noteCopies(root, out)
  return out
}

/** Adds copies to the project's records (a path copied again takes its new licence), and its CREDITS.md. */
const noteCopies = (root: string, copied: { id: string; path: string; license: string }[]): void => void saveRecords(root, copied)

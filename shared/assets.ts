/**
 * The asset library: art, sound effects, music and voice to build with, kept once and found by searching. Built-in
 * pieces and sounds come with Plotter (never stored); pictures and sounds the user imports (bought packs) or keeps from
 * the AI are stored in userData/assets with a small index the AI fills in (name, area, tags, what it is), so the user and
 * the AI can find what matches. One object feeds the library, the prototype's Assets panel and the tests.
 */

import type { ElementKind } from './prototype'

/** The ways PixelLab draws a creature facing (its own names). */
export const PIXEL_FACINGS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const
export type PixelFacing = (typeof PIXEL_FACINGS)[number]

export type AssetKind = 'piece' | 'picture' | 'sound' | 'music' | 'voice'
export const ASSET_KINDS: { id: AssetKind; label: string }[] = [
  { id: 'piece', label: 'Pieces' },
  { id: 'picture', label: 'Pictures' },
  { id: 'sound', label: 'Sounds' },
  { id: 'music', label: 'Music' },
  { id: 'voice', label: 'Voice' }
]

/** A sound Plotter makes itself (no file): a short tune played by the browser. */
export type SynthSound = 'coin' | 'jump' | 'hurt' | 'win' | 'lose' | 'click' | 'power'

export interface Asset {
  id: string
  kind: AssetKind
  name: string
  /** what it is about, to sort and find by: Characters, Pickups, Hazards, Platforms, Goals, Menus, Buttons, Effects, Music… */
  area: string
  tags: string[]
  /** what it looks or sounds like, in a few words */
  about: string
  /** what it does when placed, as text the user can rewrite (a piece with a purpose; Set up reads it) */
  does?: string
  source: 'built-in' | 'ai' | 'imported'
  /** where it came from and on what terms (an imported pack's licence) */
  license?: string
  /** an imported or kept file: its name in the library's files folder, and its type */
  file?: string
  mime?: string
  /** the folder and file name it was imported from (what the AI organises it by) */
  from?: string
  /** the pack it came in (the top folder of a folder brought in), so a game's sounds can keep to one pack */
  pack?: string
  /** a piece: the elements it places, sized in % of the screen, the first one where it is dropped */
  piece?: Record<string, unknown>[]
  /** a built-in sound: the tune Plotter plays */
  synth?: SynthSound
  /** the AI has named and sorted it (an import waits for it) */
  organized?: boolean
  addedAt: number
}

/**
 * Something the AI just made (a picture, a sound, music, a voice line), not in the library yet: kept when the user keeps
 * it or uses it.
 */
export interface AssetDraft {
  draft: true
  kind: AssetKind
  name: string
  /** what was asked for, in the user's words */
  about: string
  mime: string
  /** the file, as a data URL */
  data: string
  /** a picture: the art style it was drawn in (in words, or like “an asset”) */
  look?: string
  /** a picture drawn like one in the library: that asset's id */
  styleOf?: string
  /** who drew it, when not the user's image model (PixelLab) */
  made?: string
}

/** Art styles to draw in (besides the work's own look, and the user's own words). */
export const ART_STYLES: { id: string; label: string; words: string }[] = [
  { id: 'pixel', label: 'Pixel art', words: 'pixel art, crisp pixels, limited palette' },
  { id: 'cartoon', label: 'Cartoon', words: 'cartoon, bold clean outlines, bright flat colours' },
  { id: 'hand', label: 'Hand-drawn', words: 'hand-drawn, pencil and ink lines, sketchy' },
  { id: 'vector', label: 'Flat vector', words: 'flat vector illustration, simple shapes, no outlines' },
  { id: 'water', label: 'Watercolour', words: 'watercolour painting, soft edges, paper texture' },
  { id: 'paint', label: 'Painterly', words: 'painterly digital painting, visible brush strokes' },
  { id: 'lowpoly', label: 'Low-poly 3D', words: 'low-poly 3D render, flat shaded facets' },
  { id: 'real', label: 'Realistic', words: 'realistic, detailed, natural lighting' }
]

/** What the AI can make here, by whose key: pictures with the image key or PixelLab, sounds, music and voice with ElevenLabs. */
export interface MakeStatus {
  picture: boolean
  pixellab: boolean
  sound: boolean
}

/** A sound attached to a piece, and the moment it plays. */
export type SoundOn = 'pickup' | 'hurt' | 'click' | 'win' | 'lose' | 'jump' | 'appear'
export const SOUND_ONS: SoundOn[] = ['pickup', 'hurt', 'click', 'win', 'lose', 'jump', 'appear']

const piece = (id: string, name: string, area: string, tags: string[], about: string, does: string, elements: Record<string, unknown>[]): Asset => ({ id: `b-${id}`, kind: 'piece', name, area, tags, about, does, source: 'built-in', piece: elements, organized: true, addedAt: 0 })
const box = (kind: ElementKind, w: number, h: number, more: Record<string, unknown> = {}): Record<string, unknown> => ({ kind, w, h, ...more })
const sound = (id: SoundOn | SynthSound, name: string, tags: string[], about: string, synth: SynthSound): Asset => ({ id: `b-sfx-${id}`, kind: 'sound', name, area: 'Effects', tags, about, source: 'built-in', synth, organized: true, addedAt: 0 })

/** What comes with Plotter: game and app pieces with what they do already set, and a few sounds. */
export const BUILT_IN: Asset[] = [
  piece('player', 'Player', 'Characters', ['hero', 'character', 'avatar', 'slime'], 'the one the user steers', 'The player: runs and jumps with the arrow keys and Space; when it loses all health it goes back to the start.', [box('player', 7, 9, { label: 'Player', role: 'hero' })]),
  piece('coin', 'Coin', 'Pickups', ['coin', 'collect', 'money', 'gold'], 'a small round coin', 'Collect it: the coin counter goes up by one.', [box('box', 3, 5, { label: '●', job: 'pickup', role: 'cta', motion: 'pulse' })]),
  piece('gem', 'Gem', 'Pickups', ['gem', 'crystal', 'collect', 'treasure'], 'a shiny gem', 'Collect it: worth more than a coin.', [box('box', 3.5, 5.5, { label: '◆', job: 'pickup', role: 'cta', motion: 'float' })]),
  piece('key', 'Key', 'Pickups', ['key', 'unlock', 'collect'], 'a small key', 'Collect it to open the door.', [box('box', 4, 5, { label: '⚿', job: 'pickup', role: 'cta' })]),
  piece('spike', 'Spikes', 'Hazards', ['spike', 'thorn', 'trap', 'danger'], 'a row of sharp spikes', 'Touching it hurts the player.', [box('box', 10, 4, { label: '▲▲▲', job: 'hazard', role: 'danger' })]),
  piece('enemy', 'Walking enemy', 'Hazards', ['enemy', 'monster', 'patrol', 'danger'], 'a small creature that walks', 'Walks back and forth; touching it hurts the player.', [box('box', 6, 7, { label: '◕◕', job: 'hazard', role: 'danger', motion: 'patrol' })]),
  piece('pit', 'Pit', 'Hazards', ['pit', 'hole', 'gap', 'water', 'lava'], 'a gap to fall into', 'Falling in hurts the player.', [box('box', 12, 5, { label: '', job: 'hazard', role: 'danger' })]),
  piece('ground', 'Ground', 'Platforms', ['ground', 'floor', 'land', 'terrain'], 'a long strip of ground', 'The player stands and walks on it.', [box('box', 100, 10, { label: '', job: 'solid', role: 'card' })]),
  piece('platform', 'Platform', 'Platforms', ['platform', 'ledge', 'step', 'block'], 'a ledge to jump on', 'The player can stand on it and jump from it.', [box('box', 18, 4, { label: '', job: 'solid', role: 'card' })]),
  piece('moving-platform', 'Moving platform', 'Platforms', ['platform', 'moving', 'lift', 'elevator'], 'a ledge that moves back and forth', 'Moves back and forth and carries the player standing on it.', [box('box', 16, 4, { label: '', job: 'solid', role: 'card', motion: 'patrol' })]),
  piece('flag', 'Goal flag', 'Goals', ['flag', 'goal', 'finish', 'end'], 'a flag at the end', 'Reaching it wins the level.', [box('box', 4, 12, { label: '⚑', job: 'goal', role: 'cta' })]),
  piece('door', 'Door', 'Goals', ['door', 'exit', 'portal', 'next'], 'a door to the next place', 'Walking into it goes to the next screen.', [box('box', 7, 14, { label: '▯', job: 'goal', role: 'card' })]),
  piece('health', 'Health bar', 'Game interface', ['health', 'life', 'hp', 'bar'], 'a bar that shows health', 'Shows the player’s health; it drops each time the player is hurt.', [box('bar', 22, 3, { label: 'Health', fill: 100, drain: 'hit' })]),
  piece('coins-counter', 'Coin counter', 'Game interface', ['score', 'coins', 'counter', 'collected'], 'a count of what was collected', 'Counts the coins collected, as 3 / 8.', [box('counter', 16, 5, { label: 'Coins', count: { from: 0, step: 1, every: 1000, on: 'pickup' } })]),
  piece('timer', 'Timer', 'Game interface', ['timer', 'time', 'countdown', 'clock'], 'a clock that runs down', 'Counts down from 60 seconds.', [box('counter', 14, 5, { label: 'Time', count: { from: 60, step: -1, every: 1000 } })]),
  piece('title', 'Title', 'Text', ['title', 'heading', 'logo', 'name'], 'a big title', 'The name of the game or app, big and centred.', [box('text', 60, 10, { label: 'Title', role: 'hero' })]),
  piece('text', 'Text', 'Text', ['text', 'words', 'label', 'paragraph'], 'a line of words', 'A line of text.', [box('text', 40, 6, { label: 'Some words' })]),
  piece('button', 'Button', 'Buttons', ['button', 'click', 'tap', 'action'], 'a button to press', 'Pressing it goes to the next screen.', [box('button', 22, 8, { label: 'Play', role: 'cta' })]),
  piece('back', 'Back button', 'Buttons', ['back', 'return', 'close'], 'a button that goes back', 'Pressing it goes back to the screen before.', [box('button', 14, 7, { label: '‹ Back' })]),
  piece('menu', 'Menu', 'Menus', ['menu', 'pause', 'options', 'list'], 'a card with three buttons', 'A menu: Resume goes back to the game, Restart starts the level again, Quit goes to the title.', [
    box('box', 36, 46, { label: '', role: 'card' }),
    box('button', 28, 8, { label: 'Resume', role: 'cta', dx: 4, dy: 6 }),
    box('button', 28, 8, { label: 'Restart', dx: 4, dy: 18 }),
    box('button', 28, 8, { label: 'Quit', dx: 4, dy: 30 })
  ]),
  piece('card', 'Card', 'Menus', ['card', 'panel', 'box', 'window'], 'a panel to put things on', 'A panel that groups what is on it.', [box('box', 40, 30, { label: '', role: 'card' })]),
  piece('picture', 'Picture frame', 'Pictures', ['picture', 'image', 'photo', 'sprite'], 'a place for a picture', 'A picture (add one, or drop a picture from the library on it).', [box('image', 24, 24, { label: 'Picture' })]),
  sound('pickup', 'Coin', ['coin', 'collect', 'pickup', 'ding'], 'a bright two-note ding', 'coin'),
  sound('jump', 'Jump', ['jump', 'hop', 'bounce'], 'a quick rising boing', 'jump'),
  sound('hurt', 'Hurt', ['hurt', 'hit', 'damage', 'ouch'], 'a short falling buzz', 'hurt'),
  sound('win', 'Win', ['win', 'victory', 'level clear', 'fanfare'], 'a happy little rising tune', 'win'),
  sound('lose', 'Lose', ['lose', 'game over', 'fail'], 'a sad falling tune', 'lose'),
  sound('click', 'Click', ['click', 'tap', 'button', 'ui'], 'a soft tick', 'click'),
  sound('power', 'Power up', ['power up', 'bonus', 'magic', 'sparkle'], 'a sparkling rise', 'power')
]

/** A game's moments a prototype has a sound for (matched from a pack, or set by hand), as they read on screen and to the AI. */
export const GAME_MOMENTS: { on: SoundOn; label: string; what: string }[] = [
  { on: 'pickup', label: 'Collect', what: 'something is collected (a coin, a gem)' },
  { on: 'jump', label: 'Jump', what: 'the player jumps' },
  { on: 'hurt', label: 'Hurt', what: 'the player is hurt' },
  { on: 'click', label: 'Click', what: 'a button is pressed' },
  { on: 'win', label: 'Win', what: 'a level is won' },
  { on: 'lose', label: 'Lose', what: 'a level is lost' }
]

/** The built-in sound that fits a moment, when a piece has none of its own. */
export const DEFAULT_SOUND: Partial<Record<SoundOn, SynthSound>> = { pickup: 'coin', hurt: 'hurt', win: 'win', lose: 'lose', jump: 'jump', click: 'click' }

const words = (s: string): string[] =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/**
 * Finds assets for a search: every word should match its name, tags, area or what it is (a name or tag weighs most);
 * the best first, then the most recently added. No search words: everything of that kind, sorted by area.
 */
export function searchAssets(all: Asset[], query: string, kind?: AssetKind): Asset[] {
  const pool = kind ? all.filter((a) => a.kind === kind) : all
  const q = words(query)
  if (!q.length) return [...pool].sort((a, b) => a.area.localeCompare(b.area) || a.name.localeCompare(b.name))
  const scored = pool
    .map((a) => {
      const name = words(a.name)
      const tags = a.tags.flatMap(words)
      const rest = [...words(a.area), ...words(a.about), ...words(a.does ?? ''), ...words(a.pack ?? '')]
      let score = 0
      for (const w of q) {
        const hit = (list: string[]): boolean => list.some((x) => x === w || x.startsWith(w) || (w.length > 3 && x.includes(w)))
        if (hit(name)) score += 4
        else if (hit(tags)) score += 3
        else if (hit(rest)) score += 1
        else return { a, score: -1 }
      }
      return { a, score }
    })
    .filter((x) => x.score > 0)
  return scored.sort((x, y) => y.score - x.score || y.a.addedAt - x.a.addedAt).map((x) => x.a)
}

/**
 * A builder's search names the whole need (a flame-type cub's arena sprite), so an asset lacking one of its words
 * still fits when it has the rest: the assets holding the most of its words first (for when none holds them all).
 */
export function nearestAssets(all: Asset[], query: string, kind?: AssetKind): Asset[] {
  const asked = [...new Set(words(query).filter((w) => w.length > 2))]
  const hits = new Map<Asset, number>()
  for (const w of asked) for (const a of searchAssets(all, w, kind)) hits.set(a, (hits.get(a) ?? 0) + 1)
  return [...hits].sort((x, y) => y[1] - x[1] || y[0].addedAt - x[0].addedAt).map(([a]) => a)
}

/** The kind of asset a file is, by its type and name (null: not one the library keeps). */
export function kindOfFile(mime: string, name: string): AssetKind | null {
  if (/^image\/(png|jpe?g|gif|webp|svg\+xml)$/.test(mime) || /\.(png|jpe?g|gif|webp|svg)$/i.test(name)) return 'picture'
  if (/^audio\//.test(mime) || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(name)) return /(music|bgm|theme|song|loop|track|ambien)/i.test(name) ? 'music' : /(voice|vo_|dialog|line|speech|narrat)/i.test(name) ? 'voice' : 'sound'
  return null
}

/** A file in a bought pack that says on what terms it comes (LICENSE.txt, readme.md, credits…). */
export const isLicenceFile = (name: string): boolean => /(^|\/)(licen[cs]e|copying|readme|credits?|attribution|terms)[^/]*(\.(txt|md))?$/i.test(name) && !/\.(png|jpe?g|gif|webp|svg|mp3|wav|ogg|m4a|flac|aac)$/i.test(name)

/**
 * What a pack's licence file says, short enough to keep on each asset: the licence's name when it is a known one, else
 * its first words; null when it says nothing about terms (a readme about something else).
 */
export function licenceFrom(text: string, file: string): string | null {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!t) return null
  const named: [RegExp, string][] = [
    [/\bCC0\b|public domain|creative commons zero/i, 'CC0 (public domain)'],
    [/CC[- ]BY[- ]NC[- ]SA|Attribution[- ]NonCommercial[- ]ShareAlike/i, 'CC BY-NC-SA'],
    [/CC[- ]BY[- ]NC|Attribution[- ]NonCommercial/i, 'CC BY-NC'],
    [/CC[- ]BY[- ]SA|Attribution[- ]ShareAlike/i, 'CC BY-SA'],
    [/CC[- ]BY\b|Creative Commons Attribution/i, 'CC BY'],
    [/\bMIT License\b/i, 'MIT'],
    [/royalty[- ]free/i, 'Royalty-free']
  ]
  const base = file.split('/').pop() ?? file
  const hit = named.find(([re]) => re.test(t))
  if (hit) return `${hit[1]} (${base})`
  // a readme counts only when it speaks of terms
  if (/readme/i.test(base) && !/licen[cs]|credit|attribut|commercial|permission|terms/i.test(t)) return null
  return `${t.slice(0, 150)}${t.length > 150 ? '…' : ''} (${base})`
}

import type { AssetKind } from '../../shared/assets'
import type { IdeaBecomes, RecipeKind } from '../../shared/api'
/**
 * Plotter's colour language: every kind of thing has a hue and a white line icon on a gradient tile, the same on every
 * page (a project is always red with its folder, a skill blue with its book), so what something is shows before it is
 * read. A card, tab count or heading takes its kind's hue through one CSS variable (--kind); its tints are mixed from it
 * in the stylesheet, so dark mode follows. Things the user names (a company, a connection) keep their made logo from
 * tint(); this is for kinds. Green means done or on; the accent orange stays for the main action.
 */
import type { CSSProperties, JSX, ReactNode } from 'react'

export const HUE = {
  purple: '#7950f2',
  blue: '#1c7ed6',
  indigo: '#3b5bdb',
  cyan: '#1098ad',
  teal: '#0ca678',
  amber: '#f08c00',
  gold: '#c2780c',
  coral: '#ff6b6b',
  pink: '#e64980',
  grape: '#9c36b5',
  red: '#f03e3e',
  grey: '#868e96',
  green: '#2f9e44'
} as const

export type Look = { hue: string; icon: string }

const ICON = {
  idea: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z',
  chat: 'M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z',
  project: 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
  todo: 'M8.5 12l2.5 2.5 4.5-5M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4z',
  workflow: 'M6 8.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM18 14.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM6 20.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM8 7l8 4M8 17l8-4',
  teamChat: 'M4 6.5h10a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H8.5L5 18.5v-3H4A1.5 1.5 0 0 1 2.5 14V8A1.5 1.5 0 0 1 4 6.5zM15.5 10H20a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-.5v2.5L16.5 18',
  team: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6.5 6.5 0 0 1 3.5 6',
  role: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  decided: 'm4 6.5 1.6 1.6L8.5 5M4 13.5l1.6 1.6 2.9-3.1M12 7h8M12 14h8M4 20h16',
  stack: 'M12 3.5 3.5 8 12 12.5 20.5 8zM3.5 12 12 16.5 20.5 12M3.5 16 12 20.5 20.5 16',
  design: 'M12 20.5a8.5 8.5 0 1 1 8.5-8.5c0 2-1.5 3-3.2 3H15a1.8 1.8 0 0 0-1.3 3c.6.7.2 2.5-1.7 2.5zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01',
  build: 'M14.5 6.5a4 4 0 0 0-5.3 5.2L4 16.9V20h3.1l5.2-5.2a4 4 0 0 0 5.2-5.3l-2.5 2.5-2.4-.4-.4-2.4z',
  skill: 'M5 5.5A1.5 1.5 0 0 1 6.5 4H18v13H7a2 2 0 0 0-2 2zM5 19a2 2 0 0 0 2 2h11v-4M9 8h5',
  plugin: 'M9 3.5v4.5M15 3.5v4.5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v3.5',
  ability: 'M13 3.5 5.5 13.5H12l-1 7 7.5-10H12z',
  picture: 'M5.5 4.5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM3.5 16l5-5 4 4 2.5-2.5 5.5 5.5M15.5 9h.01',
  sound: 'M4.5 9.5h3.5l4.5-4v13l-4.5-4H4.5zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
  music: 'M9 17.5V5.5l10-2v12M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  voice: 'M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v3.5',
  model3d: 'M12 3.5 4 8v8l8 4.5 8-4.5V8zM4 8l8 4.5L20 8M12 12.5V20.5',
  sprite: 'M5 5h4v4H5zM15 5h4v4h-4zM9 9h6v6H9zM5 15h4v4H5zM15 15h4v4h-4z',
  kit: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM16.5 13.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  brand: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.9z',
  performance: 'M12 20.5a8.5 8.5 0 1 1 8.5-8.5M12 12l4-4M12 12h.01',
  account: 'M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 19.5a6.5 6.5 0 0 1 13 0',
  general: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2.1-1.2L14 3h-4l-.4 2.6a7 7 0 0 0-2.1 1.2l-2.4-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.4-.9a7 7 0 0 0 2.1 1.2L10 21h4l.4-2.6a7 7 0 0 0 2.1-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z',
  features: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  connections: 'M9.5 14.5l5-5M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2',
  lab: 'M9.5 3.5h5M10.5 3.5v5.2L5 18.2A1.6 1.6 0 0 0 6.4 20.5h11.2a1.6 1.6 0 0 0 1.4-2.3L13.5 8.7V3.5M7.6 14.5h8.8',
  archive: 'M3.5 5h17v4h-17zM5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4',
  privacy: 'M12 3.5 5 6.5v5c0 4.2 3 7.8 7 9 4-1.2 7-4.8 7-9v-5z',
  done: 'M5 12.5l4.5 4.5L19 7.5',
  overdue: 'M12 8v4.5M12 16h.01M10.3 4.2 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z',
  today: 'M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  week: 'M5 5.5h14A1.5 1.5 0 0 1 20.5 7v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V7A1.5 1.5 0 0 1 5 5.5zM3.5 10h17M8 3.5v4M16 3.5v4',
  later: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2',
  nodate: 'M5 12h14',
  element: 'M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15z',
  pattern: 'M4.5 4.5h6v6h-6zM13.5 13.5h6v6h-6zM13.5 4.5h6v6h-6z',
  feature: 'M4.5 4.5h15v15h-15zM4.5 10h15M10 10v9.5',
  tokens: 'M12 3.5c3 4 5.5 6.8 5.5 10a5.5 5.5 0 0 1-11 0c0-3.2 2.5-6 5.5-10z',
  starter: 'M12 3.5c2.8 1.8 4.5 4.8 4.5 8.5l-1.8 3.5H9.3L7.5 12c0-3.7 1.7-6.7 4.5-8.5zM9.3 15.5l-1.8 4 3-1.5M14.7 15.5l1.8 4-3-1.5M12 9.5h.01',
  part: 'M5.5 7.5h3.5a2 2 0 1 1 4 0h3.5V11a2 2 0 1 1 0 4v3.5h-11z',
  study: 'M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM15 15l4.5 4.5M8 10.5h5M10.5 8v5',
  effect: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10zM19 3v3M17.5 4.5h3',
  analysis: 'M4.5 19.5h15M7 16v-4.5M12 16V6.5M17 16v-7',
  release: 'M12 3.5 5 6v5.5c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6l-7-2.5ZM9 12l2.2 2.2 3.8-4'
} as const

/** One look per kind, the same on every page. */
export const LOOK = {
  chat: { hue: HUE.cyan, icon: ICON.chat },
  project: { hue: HUE.red, icon: ICON.project },
  todo: { hue: HUE.teal, icon: ICON.todo },
  workflow: { hue: HUE.amber, icon: ICON.workflow },
  teamChat: { hue: HUE.grape, icon: ICON.teamChat },
  team: { hue: HUE.purple, icon: ICON.team },
  role: { hue: HUE.pink, icon: ICON.role },
  decided: { hue: HUE.green, icon: ICON.decided },
  stack: { hue: HUE.blue, icon: ICON.stack },
  design: { hue: HUE.coral, icon: ICON.design },
  build: { hue: HUE.indigo, icon: ICON.build },
  idea: { hue: HUE.pink, icon: ICON.idea },
  skill: { hue: HUE.blue, icon: ICON.skill },
  plugin: { hue: HUE.indigo, icon: ICON.plugin },
  ability: { hue: HUE.teal, icon: ICON.ability },
  picture: { hue: HUE.blue, icon: ICON.picture },
  sound: { hue: HUE.teal, icon: ICON.sound },
  music: { hue: HUE.purple, icon: ICON.music },
  voice: { hue: HUE.pink, icon: ICON.voice },
  model3d: { hue: HUE.amber, icon: ICON.model3d },
  sprite: { hue: HUE.coral, icon: ICON.sprite },
  kit: { hue: HUE.indigo, icon: ICON.kit },
  brand: { hue: HUE.grape, icon: ICON.brand },
  performance: { hue: HUE.gold, icon: ICON.performance },
  account: { hue: HUE.blue, icon: ICON.account },
  general: { hue: HUE.grey, icon: ICON.general },
  features: { hue: HUE.indigo, icon: ICON.features },
  images: { hue: HUE.pink, icon: ICON.picture },
  connections: { hue: HUE.teal, icon: ICON.connections },
  lab: { hue: HUE.cyan, icon: ICON.lab },
  archive: { hue: HUE.amber, icon: ICON.archive },
  privacy: { hue: HUE.purple, icon: ICON.privacy },
  done: { hue: HUE.green, icon: ICON.done },
  overdue: { hue: HUE.red, icon: ICON.overdue },
  today: { hue: HUE.amber, icon: ICON.today },
  week: { hue: HUE.blue, icon: ICON.week },
  later: { hue: HUE.purple, icon: ICON.later },
  nodate: { hue: HUE.grey, icon: ICON.nodate },
  element: { hue: HUE.cyan, icon: ICON.element },
  pattern: { hue: HUE.purple, icon: ICON.pattern },
  feature: { hue: HUE.amber, icon: ICON.feature },
  tokens: { hue: HUE.pink, icon: ICON.tokens },
  starter: { hue: HUE.coral, icon: ICON.starter },
  part: { hue: HUE.teal, icon: ICON.part },
  study: { hue: HUE.grape, icon: ICON.study },
  effect: { hue: HUE.pink, icon: ICON.effect },
  analysis: { hue: HUE.gold, icon: ICON.analysis },
  inbox: { hue: HUE.amber, icon: 'M4 13l2.5-7.5A2 2 0 0 1 8.4 4h7.2a2 2 0 0 1 1.9 1.5L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 13h4.5l1.5 2.5h4l1.5-2.5H20' },
  refs: { hue: HUE.cyan, icon: 'M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM15 15l5 5M8 9.5h5M8 12.5h3.5' },
  release: { hue: HUE.grape, icon: ICON.release }
} satisfies Record<string, Look>

/** each kind of asset in its hue: the library page, its picker and the Library menu */
export const ASSET_LOOK: Record<AssetKind, Look> = { piece: LOOK.sprite, picture: LOOK.picture, sound: LOOK.sound, music: LOOK.music, voice: LOOK.voice }

/**
 * Each kind a suggestion can become has a hue and a line icon of its own, the same on its card and on the Build sheet,
 * so what it becomes is seen before it is read (the families follow the sheet's groups: cool for adding to what you
 * have, bright for a new piece, warm for something bigger).
 */
export const BECOMES_LOOK: Record<IdeaBecomes, Look> = {
  line: { hue: HUE.purple, icon: 'M4 7h16M4 12h10M4 17h6M17.5 14.5v6M14.5 17.5h6' },
  effect: LOOK.effect,
  'perf-budget': LOOK.performance,
  'perf-pattern': { hue: HUE.gold, icon: ICON.pattern },
  component: LOOK.kit,
  part: LOOK.part,
  asset: LOOK.picture,
  reference: { hue: HUE.cyan, icon: 'M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM15 15l5 5M8 9.5h5M8 12.5h3.5' },
  change: { hue: HUE.grape, icon: 'M8.5 8 4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13' },
  skill: LOOK.skill,
  role: LOOK.role,
  tool: { hue: HUE.teal, icon: LOOK.build.icon },
  plugin: LOOK.plugin,
  screen: { hue: HUE.cyan, icon: 'M5.5 5h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3.5 9h17M8 13.5h5' },
  workflow: LOOK.workflow,
  project: LOOK.project,
  decide: { hue: HUE.gold, icon: 'M12 4v16M8 20h8M5 8h14M5 8l-2.5 6a2.7 2.7 0 0 0 5 0zM19 8l-2.5 6a2.7 2.7 0 0 0 5 0z' },
  capability: { hue: HUE.coral, icon: 'M10 4.5a2 2 0 0 1 4 0V6h4v4h-1.5a2 2 0 0 0 0 4H18v4h-4v-1.5a2 2 0 0 0-4 0V18H6v-4h1.5a2 2 0 0 0 0-4H6V6h4z' }
}

/** Each piece of a capability's recipe in the hue of what it is (a found tool, a skill, a role, a workflow, code, a screen). */
export const RECIPE_LOOK: Record<RecipeKind, Look> = {
  tool: BECOMES_LOOK.tool,
  skill: LOOK.skill,
  role: LOOK.role,
  workflow: LOOK.workflow,
  code: { hue: HUE.indigo, icon: 'M4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11A1.5 1.5 0 0 1 4.5 5zM7 10l2.5 2L7 14M12 14.5h4' },
  screen: BECOMES_LOOK.screen
}
export type LookKey = keyof typeof LOOK

export const hueStyle = (hue: string): CSSProperties => ({ '--kind': hue }) as CSSProperties

/** An icon on a tile of its hue (white line, soft two-tone gradient); a green tick once done, a spinner while running. */
export function Tile({ look, size = 'md', done, spin }: { look: Look; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; done?: boolean; spin?: boolean }): JSX.Element {
  return (
    <span className={`hue-tile is-${size}`} style={hueStyle(look.hue)} aria-hidden>
      {spin ? (
        <span className="hue-spin" />
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d={look.icon} />
        </svg>
      )}
      {done && <i className="hue-done">✓</i>}
    </span>
  )
}

/** A line icon in its kind's hue, with no tile (rows on the ink sidebar, a tool that is on). */
export function HueIcon({ look, size = 16 }: { look: Look; size?: number }): JSX.Element {
  return (
    <svg className="hue-icon" style={{ color: look.hue }} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={look.icon} />
    </svg>
  )
}

/** A tab whose count is a pill in its hue (filled on the open tab, its underline in that hue); put it in a .hue-tabs bar (role tablist). */
export function HueTab({ hue, on, n, onClick, children }: { hue: string; on: boolean; n?: number; onClick: () => void; children: ReactNode }): JSX.Element {
  return (
    <button role="tab" aria-selected={on} className={on ? 'on' : ''} style={hueStyle(hue)} onClick={onClick}>
      {children}
      {n !== undefined && <span className="hue-n">{n}</span>}
    </button>
  )
}

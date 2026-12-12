/**
 * What every library keeps, described once: each kind's name, one line on what it is (where it lands, who makes it and its
 * fields, with their hints and examples, are in kindFields.ts, loaded only where an item is written: the main process and the Keep
 * form, so the first screen never carries them). A new kind is one entry here, its fields and its store's save
 * (private/main/intake.ts).
 */

/** Kinds a library keeps as they are (filed, not built). */
export type KeepKind = 'line' | 'effect' | 'perf-budget' | 'perf-pattern' | 'component' | 'part' | 'asset' | 'reference' | 'skill' | 'role' | 'tool'
/** Kinds a suggestion becomes only through a build (a chat or Claude Code makes it with the user). */
export type BuildKind = 'plugin' | 'screen' | 'change' | 'workflow' | 'project' | 'decide' | 'capability'
export type IdeaBecomes = KeepKind | BuildKind

export interface KindInfo {
  label: string
  about: string
  /** Only a coding AI can give it (its files are in a project folder). */
  folder?: boolean
  /** Kept in a chat's research, as its evidence: only a research method gives it, and it goes in at once (with an undo). */
  research?: boolean
  /** On the Build sheet's choice of what a suggestion becomes, and in which group. */
  group?: 'add' | 'piece'
}

/** Smallest first: a chat picks the smallest that does the job. */
export const KEEP_KINDS: Record<KeepKind, KindInfo> = {
  line: {
    label: 'Line in a skill',
    about: 'a guideline added to one you have',
    group: 'add',
  },
  effect: {
    label: 'Effect',
    about: 'what a moment should make a player feel, and a way to do it',
    group: 'add',
  },
  'perf-budget': {
    label: 'Speed budget',
    about: 'a limit every app must meet, with how to measure it',
    group: 'add',
  },
  'perf-pattern': {
    label: 'Speed pattern',
    about: 'reusable code that keeps apps fast',
    group: 'add',
  },
  component: {
    label: 'Design kit piece',
    about: 'an interface piece every app can use',
    group: 'add',
  },
  part: {
    label: 'Part',
    about: 'proven code with its test, for the next app to copy',
    folder: true,
  },
  asset: {
    label: 'Asset',
    about: 'a picture, sound, music or voice to build with',
    folder: true,
  },
  reference: {
    label: 'Reference',
    about: 'a clip, sound or page that shows something worth borrowing',
    research: true,
  },
  skill: {
    label: 'Skill',
    about: 'know-how a chat follows',
    group: 'piece',
  },
  role: {
    label: 'Role',
    about: 'a character with a job',
    group: 'piece',
  },
  tool: {
    label: 'Tool',
    about: 'an MCP server or web API in the Market',
    group: 'piece',
  }
}

export const BUILD_KINDS: Record<BuildKind, { label: string; about: string; group: 'piece' | 'big' | 'add' }> = {
  plugin: { label: 'Plugin', about: 'tools and skills bundled', group: 'piece' },
  screen: { label: 'Plugin with a screen', about: 'a feature with its own panel', group: 'piece' },
  change: { label: 'Project change', about: "a change to a project's code", group: 'add' },
  workflow: { label: 'Workflow', about: 'a process mapped step by step', group: 'big' },
  project: { label: 'Project', about: 'something new to make', group: 'big' },
  decide: { label: 'Buy or build', about: 'compare, then choose', group: 'big' },
  capability: { label: 'Capability', about: 'pieces put together as one plugin', group: 'big' }
}

/** What a suggestion can become, smallest first. */
export const IDEA_BECOMES: Record<IdeaBecomes, { label: string; about: string }> = { ...KEEP_KINDS, ...BUILD_KINDS }

/** The Build sheet's choice, grouped by how big a move it is (kinds only a coding AI can give are kept, never built from a chat). */
export const IDEA_GROUPS: { label: string; kinds: IdeaBecomes[] }[] = [
  { label: 'Add to what you have', kinds: [...(Object.keys(KEEP_KINDS) as KeepKind[]).filter((k) => KEEP_KINDS[k].group === 'add'), 'change'] },
  { label: 'A new piece', kinds: [...(Object.keys(KEEP_KINDS) as KeepKind[]).filter((k) => KEEP_KINDS[k].group === 'piece'), 'plugin', 'screen'] },
  { label: 'Bigger', kinds: ['capability', 'workflow', 'project', 'decide'] }
]

export const isKeepKind = (v: unknown): v is KeepKind => typeof v === 'string' && v in KEEP_KINDS
export const isIdeaBecomes = (v: unknown): v is IdeaBecomes => typeof v === 'string' && v in IDEA_BECOMES

/** An item's name for lists: its name, else the start of its line. */
export const draftName = (draft: Record<string, unknown>): string => String(draft['name'] ?? '').trim() || String(draft['text'] ?? '').trim().slice(0, 80)

/** How an item reached a library. */
export type ItemSourceBy = 'study' | 'learned' | 'searched' | 'built' | 'tested' | 'chat' | 'you'
/** Routes whose items were only seen or read, never tried: they wait for the user's yes whatever a chat said. */
export const UNTRIED: ItemSourceBy[] = ['learned', 'searched']
/** Where an item came from, kept with it in every library. */
export interface ItemSource {
  by: ItemSourceBy
  /** The game it was seen in, the video or page, the project, or what the user named. */
  title: string
  /** A video's or page's address. */
  url?: string
  /** The second a video shows it. */
  at?: number
  chatId?: string
  projectId?: string
  /** A project folder it was built or tested in, and its files. */
  folder?: string
  files?: string[]
  /** A played study's id and moment. */
  studyId?: string
  momentId?: string
}

const BY_TEXT: Record<ItemSourceBy, string> = { study: 'Seen in', learned: 'Shown in', searched: 'Found in', built: 'Built in', tested: 'Found testing', chat: 'From a chat', you: 'Added by you' }

/** Where it came from, in a line. */
export const sourceText = (s: ItemSource): string => [BY_TEXT[s.by] ?? 'From', s.title].filter(Boolean).join(s.by === 'chat' || s.by === 'you' ? ' · ' : ' ')

/** A source's address at its second (a YouTube video starts there). */
export function sourceAt(s: { url: string; at?: number }): string {
  if (s.at === undefined) return s.url
  try {
    const u = new URL(s.url)
    if (/(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === '/watch') u.searchParams.set('t', `${s.at}s`)
    return u.toString()
  } catch {
    return s.url
  }
}

/** An item that joined one already kept (a way to an effect), with what puts it back. */
export interface JoinRecord {
  id: string
  at: number
  kind: KeepKind
  /** What it added, and to what. */
  name: string
  into: string
  itemId: string
  /** What undo removes (a way's id), or the version it brings back. */
  added: string
  /** It made a new version of `into`, not an addition. */
  version?: boolean
  source: ItemSource
}

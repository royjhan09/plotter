import type { ProjectKind } from './api'

/**
 * A project's scope: who it is for, whether money moves, what it keeps. Said once, it switches off the work it rules
 * out (a personal app needs no privacy page, no per-user limits, no sales tax), so guidelines and release checks carry
 * the scope they are for. An answer not given yet rules nothing out.
 */
export interface ProjectScope {
  /** Just me, people I know (family, friends), or anyone. */
  who?: 'me' | 'known' | 'public'
  /** Free, or people pay for it (a purchase, a subscription). */
  money?: 'free' | 'they-pay'
  /** Each use costs the maker: an AI or another paid API on their key. */
  metered?: boolean
  /** What it keeps: nothing, on the user's own device, or accounts on a server. */
  data?: 'none' | 'device' | 'accounts'
  /** What was said to be out of scope ("no phone version"), one line each. */
  out?: string[]
  /** Filled in by the AI from the talk, not yet confirmed by the user. */
  guessed?: boolean
}

/** What a guideline or a check can be for: each a value of one of the scope's answers. */
export type ScopeTag = 'personal' | 'known' | 'public' | 'paid' | 'metered' | 'accounts' | 'local-data'

/** Which answer each tag belongs to, and whether the scope has it (undefined: that answer is not given yet). */
const TAG_OF: Record<ScopeTag, (s: ProjectScope) => boolean | undefined> = {
  personal: (s) => (s.who ? s.who === 'me' : undefined),
  known: (s) => (s.who ? s.who === 'known' : undefined),
  public: (s) => (s.who ? s.who === 'public' : undefined),
  paid: (s) => (s.money ? s.money === 'they-pay' : undefined),
  metered: (s) => s.metered,
  accounts: (s) => (s.data ? s.data === 'accounts' : undefined),
  'local-data': (s) => (s.data ? s.data === 'device' : undefined)
}

/**
 * Does something for these scope tags fit a project of this scope? It fits when it is for no scope in particular, when
 * one of its tags holds, or when an answer one of its tags depends on is not given yet (nothing is ruled out unsaid).
 */
export function fitsScope(tags: ScopeTag[] | undefined, scope: ProjectScope | undefined): boolean {
  if (!tags?.length) return true
  return tags.some((t) => TAG_OF[t](scope ?? {}) !== false)
}

/** The scope's answers on screen and for the model, in the order they are asked. */
export const SCOPE_ASKS = {
  who: { label: 'Who uses it', options: [{ id: 'me', label: 'Just me' }, { id: 'known', label: 'People I know' }, { id: 'public', label: 'Anyone' }] },
  money: { label: 'Money', options: [{ id: 'free', label: 'Free' }, { id: 'they-pay', label: 'They pay' }] },
  metered: { label: 'Each use costs you', options: [{ id: 'no', label: 'No' }, { id: 'yes', label: 'Yes (an AI or paid API)' }] },
  data: { label: 'What it keeps', options: [{ id: 'none', label: 'Nothing' }, { id: 'device', label: 'On their device' }, { id: 'accounts', label: 'Accounts on a server' }] }
} as const

/** Whether every answer is given (the way's Set the scope step is done when it is, and not only guessed). */
export const scopeSet = (s: ProjectScope | undefined): boolean => !!s && !s.guessed && !!s.who && !!s.money && s.metered !== undefined && !!s.data

/** Cleans a scope from the screen or a tool: only known answers, a few short out-of-scope lines (null: nothing left). */
export function cleanScope(raw: unknown): ProjectScope | null {
  const r = (raw ?? {}) as Record<string, unknown>
  const pick = <T extends string>(v: unknown, ok: readonly T[]): T | undefined => (ok.includes(v as T) ? (v as T) : undefined)
  const out = Array.isArray(r['out']) ? [...new Set(r['out'].map((x) => String(x).trim().slice(0, 120)).filter(Boolean))].slice(0, 12) : []
  const s: ProjectScope = {
    ...(pick(r['who'], ['me', 'known', 'public'] as const) ? { who: pick(r['who'], ['me', 'known', 'public'] as const)! } : {}),
    ...(pick(r['money'], ['free', 'they-pay'] as const) ? { money: pick(r['money'], ['free', 'they-pay'] as const)! } : {}),
    ...(typeof r['metered'] === 'boolean' ? { metered: r['metered'] } : {}),
    ...(pick(r['data'], ['none', 'device', 'accounts'] as const) ? { data: pick(r['data'], ['none', 'device', 'accounts'] as const)! } : {}),
    ...(out.length ? { out } : {}),
    ...(r['guessed'] === true ? { guessed: true } : {})
  }
  return Object.keys(s).some((k) => k !== 'guessed') ? s : null
}

const PLATFORM: Partial<Record<ProjectKind, string>> = { desktop: 'desktop', site: 'web', mobile: 'phone' }

/** The scope as one line for the model ("Scope: just me · desktop · free · nothing kept · out: phone version"; empty: none said). */
export function scopeLine(s: ProjectScope | undefined, kinds: ProjectKind[] = []): string {
  if (!s) return ''
  const label = (k: keyof typeof SCOPE_ASKS, id: string | undefined): string => {
    const l = id ? ((SCOPE_ASKS[k].options as readonly { id: string; label: string }[]).find((o) => o.id === id)?.label ?? '') : ''
    return l && l[0]!.toLowerCase() + l.slice(1)
  }
  const parts = [
    label('who', s.who),
    kinds.flatMap((k) => PLATFORM[k] ?? []).join(' and '),
    label('money', s.money),
    s.metered === undefined ? '' : s.metered ? 'each use costs the maker' : '',
    s.data ? `keeps ${label('data', s.data)}` : '',
    s.out?.length ? `out of scope: ${s.out.join('; ')}` : ''
  ].filter(Boolean)
  const open = (['who', 'money', 'metered', 'data'] as const).filter((k) => s[k] === undefined)
  return parts.length ? `Scope${s.guessed ? ' (guessed from the talk, not confirmed)' : ''}: ${parts.join(' · ')}${open.length ? ` (not said yet: ${open.join(', ')})` : ''}` : ''
}
